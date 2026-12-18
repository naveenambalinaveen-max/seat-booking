# Computer Lab Seat Booking

React, PHP, and MySQL app for booking campus computer-lab seats.

The MySQL schema follows the ER diagram and defines `Student`, `Lab`, `Admin`,
`Computer_Seat`, and `Booking`, with foreign keys between bookings, seats, labs,
and administrators.

See [XAMPP-SETUP.md](./XAMPP-SETUP.md) for database import, administrator setup,
and launch instructions.

For local development, copy the project to `C:\xampp\htdocs\lab-seat-booking`,
start Apache and MySQL in XAMPP, then run:

```powershell
npm install
npm run dev
```

The Vite server proxies `/api` requests to
`C:\xampp\htdocs\lab-seat-booking`.
