# StaffPay Pro — Enterprise HR & Payroll Suite

A complete employee management, department tracking, tenure calculation, and M-Pesa B2C payroll disbursement web system.

## Quick Setup Guide
1. **Import Database:** Open phpMyAdmin (`http://localhost/phpmyadmin`), go to the **Import** tab, and import `database.sql`.
2. **Install Dependencies:** Open a terminal inside this folder and run:
   `npm install`
3. **Configure Environment:** Update `.env` with your MySQL database credentials and a custom `JWT_SECRET`.
4. **Start the Application:** Run `node server.js` and open `http://localhost:3000`.
5. **Register Business:** Click **Register Business** on the login screen to set up your company name and admin password.
6. **Configure M-Pesa Payouts (Optional):** Click **M-Pesa API Settings** in the top navigation bar to connect your Safaricom Daraja B2C Paybill keys, or keep it on **Manual Log**.
