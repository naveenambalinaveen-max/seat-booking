<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

$allowedOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173'];
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Credentials: true');
    header('Vary: Origin');
}
header('Access-Control-Allow-Headers: Content-Type');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

session_set_cookie_params([
    'httponly' => true,
    'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
    'samesite' => 'Lax',
]);
session_start();

const TIME_SLOTS = [
    '08:00' => '08:00 AM – 10:00 AM',
    '10:00' => '10:00 AM – 12:00 PM',
    '12:00' => '12:00 PM – 02:00 PM',
    '14:00' => '02:00 PM – 04:00 PM',
    '16:00' => '04:00 PM – 06:00 PM',
];
const MAX_ADDITIONAL_SEATS = 5;

function respond(array $data, int $status = 200): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function requestData(): array
{
    $raw = file_get_contents('php://input');
    $data = json_decode($raw === false ? '' : $raw, true);
    if (!is_array($data)) {
        respond(['error' => 'Request body must be valid JSON.'], 400);
    }
    return $data;
}

function requireUser(): array
{
    if (!isset($_SESSION['user']) || !is_array($_SESSION['user'])) {
        respond(['error' => 'Please sign in to continue.'], 401);
    }
    return $_SESSION['user'];
}

function requireAdmin(array $user): void
{
    if ($user['role'] !== 'admin') {
        respond(['error' => 'Administrator access is required.'], 403);
    }
}

function bookingCode(): string
{
    return 'LAB-' . strtoupper(bin2hex(random_bytes(4)));
}

function validDate(mixed $value): bool
{
    if (!is_string($value)) {
        return false;
    }
    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);
    return $date !== false
        && $date->format('Y-m-d') === $value
        && $value >= (new DateTimeImmutable('today'))->format('Y-m-d');
}

function handleRequest(): never
{
    $action = $_GET['action'] ?? '';
    $method = $_SERVER['REQUEST_METHOD'];
    $db = database();

    if ($action === 'login' && $method === 'POST') {
        $data = requestData();
        $identity = trim((string)($data['collegeId'] ?? ''));
        $password = (string)($data['password'] ?? '');
        $role = (string)($data['role'] ?? '');
        if ($identity === '' || $password === '' || !in_array($role, ['student', 'admin'], true)) {
            respond(['error' => 'Enter your ID/username and password.'], 422);
        }

        if ($role === 'student') {
            $statement = $db->prepare('
                SELECT student_id AS account_id, student_id AS identity, name, password_hash
                FROM Student WHERE student_id = ?
            ');
        } else {
            $statement = $db->prepare('
                SELECT admin_id AS account_id, username AS identity, name, password_hash
                FROM Admin WHERE username = ?
            ');
        }
        $statement->execute([$identity]);
        $account = $statement->fetch();
        if (!$account || !password_verify($password, $account['password_hash'])) {
            respond(['error' => 'The ID/username, password or account type is incorrect.'], 401);
        }

        session_regenerate_id(true);
        $_SESSION['user'] = [
            'id' => $account['account_id'],
            'collegeId' => $account['identity'],
            'name' => $account['name'],
            'role' => $role,
        ];
        respond(['user' => $_SESSION['user']]);
    }

    if ($action === 'register' && $method === 'POST') {
        $data = requestData();
        $studentId = trim((string)($data['collegeId'] ?? ''));
        $name = trim((string)($data['name'] ?? ''));
        $email = trim((string)($data['email'] ?? ''));
        $password = (string)($data['password'] ?? '');
        if (
            $studentId === ''
            || strlen($studentId) > 80
            || $name === ''
            || strlen($name) > 120
            || !filter_var($email, FILTER_VALIDATE_EMAIL)
            || strlen($email) > 254
            || strlen($password) < 8
        ) {
            respond(['error' => 'Enter a student ID, name, valid email, and password of at least 8 characters.'], 422);
        }

        try {
            $statement = $db->prepare('
                INSERT INTO Student (student_id, name, email, password_hash)
                VALUES (?, ?, ?, ?)
            ');
            $statement->execute([
                $studentId,
                $name,
                $email,
                password_hash($password, PASSWORD_DEFAULT),
            ]);
        } catch (PDOException $error) {
            if ($error->getCode() === '23000') {
                respond(['error' => 'That student ID or email is already registered.'], 409);
            }
            throw $error;
        }

        session_regenerate_id(true);
        $_SESSION['user'] = [
            'id' => $studentId,
            'collegeId' => $studentId,
            'name' => $name,
            'role' => 'student',
        ];
        respond(['user' => $_SESSION['user']], 201);
    }

    if ($action === 'logout' && $method === 'POST') {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $params = session_get_cookie_params();
            setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
        }
        session_destroy();
        respond(['ok' => true]);
    }

    if ($action === 'bootstrap' && $method === 'GET') {
        $user = requireUser();
        $labs = $db->query('
            SELECT lab_id AS id, lab_name AS name, location, capacity
            FROM Lab ORDER BY lab_id
        ')->fetchAll();
        $seatRows = $db->query('
            SELECT seat_id, lab_id, seat_num, seat_type, seat_status, is_additional
            FROM Computer_Seat ORDER BY lab_id, seat_num
        ')->fetchAll();
        $seats = array_map(static function (array $seat): array {
            return [
                'id' => (int)$seat['seat_id'],
                'labId' => $seat['lab_id'],
                'code' => $seat['seat_num'],
                'type' => $seat['seat_type'],
                'isWorking' => $seat['seat_status'] === 'available',
                'isAdditional' => (bool)$seat['is_additional'],
            ];
        }, $seatRows);
        if ($user['role'] !== 'admin') {
            $seats = array_values(array_filter(
                $seats,
                static fn(array $seat): bool => !$seat['isAdditional']
            ));
        }
        $bookingQuery = '
            SELECT b.booking_id, b.student_id, b.booking_date, b.time_slot, b.booking_status,
                   s.seat_num AS seat, l.lab_id, l.lab_name AS lab
            FROM Booking b
            JOIN Computer_Seat s ON s.seat_id = b.seat_id
            JOIN Lab l ON l.lab_id = s.lab_id';
        if ($user['role'] === 'admin') {
            $bookingQuery .= ' ORDER BY b.created_at DESC';
            $statement = $db->query($bookingQuery);
        } else {
            $bookingQuery .= ' WHERE b.student_id = ? ORDER BY b.created_at DESC';
            $statement = $db->prepare($bookingQuery);
            $statement->execute([$user['id']]);
        }

        $bookings = array_map(static function (array $row): array {
            return [
                'id' => $row['booking_id'],
                'studentId' => $row['student_id'],
                'seat' => $row['seat'],
                'labId' => $row['lab_id'],
                'lab' => $row['lab'],
                'date' => $row['booking_date'],
                'slotId' => $row['time_slot'],
                'slot' => TIME_SLOTS[$row['time_slot']] ?? $row['time_slot'],
                'status' => ucfirst($row['booking_status']),
            ];
        }, $statement->fetchAll());

        $occupied = $db->query("
            SELECT s.seat_num AS seat, l.lab_id, b.booking_date, b.time_slot
            FROM Booking b
            JOIN Computer_Seat s ON s.seat_id = b.seat_id
            JOIN Lab l ON l.lab_id = s.lab_id
            WHERE b.booking_status = 'confirmed' AND b.booking_date >= CURRENT_DATE
        ")->fetchAll();
        $occupied = array_map(static function (array $row): array {
            return [
                'seat' => $row['seat'],
                'labId' => $row['lab_id'],
                'date' => $row['booking_date'],
                'slotId' => $row['time_slot'],
            ];
        }, $occupied);

        $students = [];
        if ($user['role'] === 'admin') {
            $students = $db->query("
                SELECT s.student_id AS collegeId, COUNT(b.booking_id) AS bookings
                FROM Student s
                LEFT JOIN Booking b
                    ON b.student_id = s.student_id AND b.booking_status = 'confirmed'
                GROUP BY s.student_id
                ORDER BY s.student_id
            ")->fetchAll();
            $students = array_map(static function (array $student): array {
                return ['collegeId' => $student['collegeId'], 'bookings' => (int)$student['bookings']];
            }, $students);
        }

        respond([
            'user' => $user,
            'labs' => $labs,
            'seats' => $seats,
            'bookings' => $bookings,
            'occupied' => $occupied,
            'students' => $students,
        ]);
    }

    if ($action === 'book' && $method === 'POST') {
        $user = requireUser();
        if ($user['role'] !== 'student') {
            respond(['error' => 'Only student accounts can book a seat.'], 403);
        }
        $data = requestData();
        $labId = (string)($data['labId'] ?? '');
        $seatCode = (string)($data['seat'] ?? '');
        $date = $data['date'] ?? null;
        $slot = (string)($data['slotId'] ?? '');
        if (!validDate($date) || !isset(TIME_SLOTS[$slot]) || $labId === '' || $seatCode === '') {
            respond(['error' => 'Choose a valid lab, future date, time slot and seat.'], 422);
        }

        $db->beginTransaction();
        try {
            $seatQuery = $db->prepare('
                    SELECT seat_id, seat_status, is_additional
                FROM Computer_Seat
                WHERE lab_id = ? AND seat_num = ?
                FOR UPDATE
            ');
            $seatQuery->execute([$labId, $seatCode]);
            $seat = $seatQuery->fetch();
            if (!$seat || $seat['seat_status'] !== 'available') {
                $db->rollBack();
                respond(['error' => 'That seat is unavailable. Please choose another.'], 409);
            }
            if ((bool)$seat['is_additional']) {
                $db->rollBack();
                respond(['error' => 'Standby seats cannot be booked directly.'], 409);
            }

            $conflictQuery = $db->prepare("
                SELECT booking_id FROM Booking
                WHERE seat_id = ? AND booking_date = ? AND time_slot = ? AND booking_status = 'confirmed'
                LIMIT 1
            ");
            $conflictQuery->execute([$seat['seat_id'], $date, $slot]);
            if ($conflictQuery->fetch()) {
                $db->rollBack();
                respond(['error' => 'That seat has already been booked for this slot.'], 409);
            }

            $code = bookingCode();
            $insert = $db->prepare('
                INSERT INTO Booking (booking_id, student_id, seat_id, booking_date, time_slot)
                VALUES (?, ?, ?, ?, ?)
            ');
            $insert->execute([$code, $user['id'], $seat['seat_id'], $date, $slot]);
            $db->commit();
            respond(['id' => $code, 'ok' => true], 201);
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
    }

    if ($action === 'cancel' && $method === 'POST') {
        $user = requireUser();
        $data = requestData();
        $statement = $db->prepare("
            UPDATE Booking SET booking_status = 'cancelled'
            WHERE booking_id = ? AND student_id = ? AND booking_status = 'confirmed'
        ");
        $statement->execute([(string)($data['bookingId'] ?? ''), $user['id']]);
        if ($statement->rowCount() === 0) {
            respond(['error' => 'Active booking not found.'], 404);
        }
        respond(['ok' => true]);
    }

    if ($action === 'seat-status' && $method === 'POST') {
        $user = requireUser();
        requireAdmin($user);
        $data = requestData();
        if (!isset($data['seatId']) || !is_numeric($data['seatId']) || !is_bool($data['isWorking'])) {
            respond(['error' => 'A valid seat and working status are required.'], 422);
        }

        $seatId = (int)$data['seatId'];
        $status = $data['isWorking'] ? 'available' : 'out_of_service';
        $db->beginTransaction();
        try {
            $seatQuery = $db->prepare('
                SELECT seat_id, lab_id FROM Computer_Seat WHERE seat_id = ? FOR UPDATE
            ');
            $seatQuery->execute([$seatId]);
            $seat = $seatQuery->fetch();
            if (!$seat) {
                $db->rollBack();
                respond(['error' => 'Seat not found.'], 404);
            }

            $statement = $db->prepare('UPDATE Computer_Seat SET seat_status = ? WHERE seat_id = ?');
            $statement->execute([$status, $seatId]);
            $reassigned = 0;
            $unassigned = 0;

            if (!$data['isWorking']) {
                $outOfServiceQuery = $db->prepare("
                    SELECT COUNT(*) FROM Computer_Seat
                    WHERE lab_id = ? AND is_additional = 0 AND seat_status = 'out_of_service'
                ");
                $outOfServiceQuery->execute([$seat['lab_id']]);
                $outOfServiceCount = (int)$outOfServiceQuery->fetchColumn();

                $standbyQuery = $db->prepare("
                    SELECT seat_id FROM Computer_Seat
                    WHERE lab_id = ? AND is_additional = 1 AND seat_status = 'available'
                    ORDER BY seat_num FOR UPDATE
                ");
                $standbyQuery->execute([$seat['lab_id']]);
                $standbySeats = array_slice($standbyQuery->fetchAll(), 0, $outOfServiceCount);

                $bookingQuery = $db->prepare("
                    SELECT booking_id, booking_date, time_slot FROM Booking
                    WHERE seat_id = ? AND booking_status = 'confirmed'
                      AND booking_date >= CURRENT_DATE
                    ORDER BY booking_date, time_slot, created_at
                    FOR UPDATE
                ");
                $bookingQuery->execute([$seatId]);

                $conflictQuery = $db->prepare("
                    SELECT booking_id FROM Booking
                    WHERE seat_id = ? AND booking_date = ? AND time_slot = ?
                      AND booking_status = 'confirmed'
                    LIMIT 1
                ");
                $moveBooking = $db->prepare("
                    UPDATE Booking SET seat_id = ?
                    WHERE booking_id = ? AND booking_status = 'confirmed'
                ");

                foreach ($bookingQuery->fetchAll() as $booking) {
                    $moved = false;
                    foreach ($standbySeats as $standby) {
                        $conflictQuery->execute([
                            $standby['seat_id'],
                            $booking['booking_date'],
                            $booking['time_slot'],
                        ]);
                        if ($conflictQuery->fetch()) {
                            continue;
                        }
                        $moveBooking->execute([$standby['seat_id'], $booking['booking_id']]);
                        $reassigned++;
                        $moved = true;
                        break;
                    }
                    if (!$moved) {
                        $unassigned++;
                    }
                }
            }

            $db->commit();
            respond(['ok' => true, 'reassigned' => $reassigned, 'unassigned' => $unassigned]);
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
    }

    if ($action === 'add-seat' && $method === 'POST') {
        $user = requireUser();
        requireAdmin($user);
        $data = requestData();
        $labId = trim((string)($data['labId'] ?? ''));
        if ($labId === '' || strlen($labId) > 20) {
            respond(['error' => 'Choose a valid lab.'], 422);
        }

        $db->beginTransaction();
        try {
            $db->query('SELECT lab_id FROM Lab ORDER BY lab_id FOR UPDATE')->fetchAll();
            $labQuery = $db->prepare('SELECT lab_id FROM Lab WHERE lab_id = ?');
            $labQuery->execute([$labId]);
            if (!$labQuery->fetch()) {
                $db->rollBack();
                respond(['error' => 'Lab not found.'], 404);
            }

            $count = (int)$db->query('
                SELECT COUNT(*) FROM Computer_Seat WHERE is_additional = 1
            ')->fetchColumn();
            if ($count >= MAX_ADDITIONAL_SEATS) {
                $db->rollBack();
                respond(['error' => 'The limit of 5 additional seats has been reached.'], 409);
            }

            $seatQuery = $db->prepare('SELECT seat_num FROM Computer_Seat WHERE lab_id = ?');
            $seatQuery->execute([$labId]);
            $prefix = strtoupper(substr($labId, -1));
            $largestNumber = 0;
            foreach ($seatQuery->fetchAll() as $existingSeat) {
                if (preg_match('/^([A-Z]+)(\d+)$/i', $existingSeat['seat_num'], $matches)) {
                    $prefix = strtoupper($matches[1]);
                    $largestNumber = max($largestNumber, (int)$matches[2]);
                }
            }
            $seatCode = $prefix . str_pad((string)($largestNumber + 1), 2, '0', STR_PAD_LEFT);
            $insert = $db->prepare("
                INSERT INTO Computer_Seat (lab_id, seat_num, seat_type, is_additional)
                VALUES (?, ?, 'Standby computer', 1)
            ");
            $insert->execute([$labId, $seatCode]);
            $seatId = (int)$db->lastInsertId();
            $db->commit();
            respond(['id' => $seatId, 'labId' => $labId, 'code' => $seatCode, 'isAdditional' => true], 201);
        } catch (Throwable $error) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $error;
        }
    }

    respond(['error' => 'Unknown action or unsupported method.'], 404);
}

try {
    handleRequest();
} catch (Throwable $error) {
    error_log((string)$error);
    respond(['error' => 'The server could not complete the request. Check the PHP and MySQL services.'], 500);
}
