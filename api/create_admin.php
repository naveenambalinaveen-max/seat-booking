<?php
declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/config.php';

function prompt(string $label): string
{
    fwrite(STDOUT, $label);
    $value = fgets(STDIN);
    return trim($value === false ? '' : $value);
}

$adminId = prompt('Admin ID: ');
$name = prompt('Admin name: ');
$username = prompt('Admin username: ');
$password = prompt('Admin password (at least 8 characters): ');

if (
    $adminId === ''
    || strlen($adminId) > 80
    || $name === ''
    || strlen($name) > 120
    || $username === ''
    || strlen($username) > 80
    || strlen($password) < 8
) {
    fwrite(STDERR, "Enter an admin ID, name, username, and password of at least 8 characters.\n");
    exit(1);
}

try {
    $db = database();
    $existing = $db->prepare('SELECT admin_id FROM Admin WHERE admin_id = ? OR username = ?');
    $existing->execute([$adminId, $username]);
    if ($existing->fetch()) {
        fwrite(STDERR, "That admin ID or username already exists.\n");
        exit(1);
    }

    $statement = $db->prepare('
        INSERT INTO Admin (admin_id, name, username, password_hash)
        VALUES (?, ?, ?, ?)
    ');
    $statement->execute([$adminId, $name, $username, password_hash($password, PASSWORD_DEFAULT)]);

    $assignLabs = $db->prepare('UPDATE Lab SET admin_id = ? WHERE admin_id IS NULL');
    $assignLabs->execute([$adminId]);
    fwrite(STDOUT, "Administrator account saved and unassigned labs linked.\n");
} catch (Throwable $error) {
    fwrite(STDERR, 'Could not create the administrator: ' . $error->getMessage() . "\n");
    exit(1);
}
