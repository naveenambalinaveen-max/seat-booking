# XAMPP setup

The API stores data in the `computer_lab_seat_booking` database. Its five
tables are `Student`, `Lab`, `Admin`, `Computer_Seat`, and `Booking`, linked by
the foreign keys shown in the ER diagram.

1. Copy the project folder to `C:\xampp\htdocs\lab-seat-booking`.
2. Start Apache and MySQL in the XAMPP Control Panel.
3. Open `http://localhost/phpmyadmin`, choose **Import**, and select
   `database.sql`.
   The schema installs a setup administrator: username `admin`, password
   `Admin@123`. Change this password after setup, or create another account
   with `api\create_admin.php`.
   If the database is already installed, import `database.sql` again to update
   each lab to 30 seats and add any missing seats, then refresh the booking
   page. Existing bookings are preserved; standby seats that conflict with
   the new seat numbers are renamed with an `S` prefix.
   If you already imported the database before adding standby PCs, run this
   once in phpMyAdmin's SQL tab:

   ```sql
   ALTER TABLE Computer_Seat
     ADD COLUMN is_additional TINYINT(1) NOT NULL DEFAULT 0;
   ```
4. Optionally create an additional administrator from a terminal in the project directory:

   ```powershell
   C:\xampp\php\php.exe api\create_admin.php
   ```

   Enter an admin ID, name, username, and a password of at least eight
   characters. Students register with their student ID, name, email, and
   password.
   Administrators can add up to five standby PCs across all labs. Standby PCs
   are never offered in the student booking picker. When a regular PC with
   confirmed bookings is marked out of service, its bookings from today onward
   are moved to an available standby PC in the same lab; affected students see
   the replacement seat in their booking details. If no standby PC is free
   for a booking's time slot, the administrator is notified.
5. Build the production frontend:

   ```powershell
   npm install
   npm run build
   ```

   Copy the contents of `dist` into the project folder so `index.html` is next
   to `api`. Then open `http://localhost/lab-seat-booking/` in your browser.
   The trailing `/` is required when opening it through the XAMPP folder.

The API uses the default XAMPP MySQL account (`root`, no password). If your
local MySQL credentials differ, update `api/config.php`. For development, start
Apache and MySQL, then run `npm run dev`; Vite proxies `/api` requests to
`C:\xampp\htdocs\lab-seat-booking`.
