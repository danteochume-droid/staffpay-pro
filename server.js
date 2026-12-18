require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const db = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'staffpay_db',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined
});
db.getConnection()
    .then(conn => {
        console.log('Connected to MySQL database: staffpay_db');
        conn.release();
    })
    .catch(err => console.error('Database connection failed:', err.message));

// 2026 Kenya Statutory Payroll Calculator (NSSF, SHIF, Housing Levy & PAYE)
function calculateKenyaPayroll(grossSalary) {
    const gross = Number(grossSalary);
    const nssf = Math.min(gross * 0.06, 6480);           // 6% capped at KES 6,480
    const shif = Math.max(gross * 0.0275, 300);          // 2.75% min KES 300
    const housingLevy = gross * 0.015;                   // 1.5% Affordable Housing Levy

    const taxable = Math.max(gross - nssf - shif - housingLevy, 0);
    let tax = 0;
    if (taxable > 0) {
        tax += Math.min(taxable, 24000) * 0.10;
        if (taxable > 24000) tax += Math.min(taxable - 24000, 8333) * 0.25;
        if (taxable > 32333) tax += Math.min(taxable - 32333, 467667) * 0.30;
        if (taxable > 500000) tax += Math.min(taxable - 500000, 300000) * 0.325;
        if (taxable > 800000) tax += (taxable - 800000) * 0.35;
    }
    const paye = Math.max(tax - 2400, 0);                // Less KES 2,400 Personal Relief
    const netPay = Math.max(gross - (nssf + shif + housingLevy + paye), 0);

    return {
        gross: Math.round(gross),
        nssf: Math.round(nssf),
        shif: Math.round(shif),
        housingLevy: Math.round(housingLevy),
        paye: Math.round(paye),
        netPay: Math.round(netPay)
    };
}

// --- AUTH ROUTES ---
app.post('/api/register', async (req, res) => {
    try {
        const { business_name, email, password } = req.body;
        const hash = await bcrypt.hash(password, 10);
        await db.query('INSERT INTO admins (business_name, email, password_hash) VALUES (?, ?, ?)', [business_name, email, hash]);
        res.json({ success: true, message: 'Business account created!' });
    } catch (err) {
        res.status(400).json({ success: false, error: err.message });
    }
});

app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const [rows] = await db.query('SELECT * FROM admins WHERE email = ?', [email]);
        if (rows.length === 0) return res.status(401).json({ error: 'Invalid email or password' });
        const valid = await bcrypt.compare(password, rows[0].password_hash);
        if (!valid) return res.status(401).json({ error: 'Invalid email or password' });
        const token = jwt.sign({ id: rows[0].id, business_name: rows[0].business_name }, process.env.JWT_SECRET, { expiresIn: '1d' });
        res.json({ success: true, token, business_name: rows[0].business_name });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- BUSINESS M-PESA SETTINGS ---
app.get('/api/settings', async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM business_settings WHERE id = 1');
        res.json(rows[0] || {});
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/settings', async (req, res) => {
    try {
        const { mpesa_mode, consumer_key, consumer_secret, shortcode, initiator_name, security_credential } = req.body;
        await db.query(
            `UPDATE business_settings SET mpesa_mode=?, consumer_key=?, consumer_secret=?, shortcode=?, initiator_name=?, security_credential=? WHERE id=1`,
            [mpesa_mode, consumer_key, consumer_secret, shortcode, initiator_name, security_credential]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- DASHBOARD STATS ---
app.get('/api/stats', async (req, res) => {
    try {
        const [[empCount]] = await db.query("SELECT COUNT(*) AS total FROM employees WHERE status = 'Active'");
        const [[deptCount]] = await db.query("SELECT COUNT(*) AS total FROM departments");
        const [[payrollSum]] = await db.query("SELECT IFNULL(SUM(base_salary), 0) AS total FROM employees WHERE status = 'Active'");
        res.json({ active_employees: empCount.total, total_departments: deptCount.total, monthly_payroll: payrollSum.total });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- DEPARTMENTS ---
app.get('/api/departments', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT d.*, COUNT(e.id) AS staff_count 
            FROM departments d 
            LEFT JOIN employees e ON d.id = e.department_id AND e.status = 'Active'
            GROUP BY d.id
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/departments', async (req, res) => {
    try {
        const { name, manager_name } = req.body;
        const [result] = await db.query('INSERT INTO departments (name, manager_name) VALUES (?, ?)', [name, manager_name]);
        res.json({ success: true, id: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- EMPLOYEES ---
app.get('/api/employees', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT e.*, d.name AS department_name,
            TIMESTAMPDIFF(YEAR, e.hire_date, CURDATE()) AS years_worked
            FROM employees e
            LEFT JOIN departments d ON e.department_id = d.id
            WHERE e.status = 'Active'
            ORDER BY e.id DESC
        `);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/employees', async (req, res) => {
    try {
        const { full_name, phone, email, department_id, job_title, hire_date, base_salary } = req.body;
        const [result] = await db.query(
            'INSERT INTO employees (full_name, phone, email, department_id, job_title, hire_date, base_salary) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [full_name, phone, email, department_id || null, job_title, hire_date, base_salary]
        );
        res.json({ success: true, id: result.insertId });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/employees/:id', async (req, res) => {
    try {
        const { base_salary, job_title } = req.body;
        await db.query('UPDATE employees SET base_salary = ?, job_title = ? WHERE id = ?', [base_salary, job_title, req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/api/employees/:id', async (req, res) => {
    try {
        await db.query("UPDATE employees SET status = 'Inactive' WHERE id = ?", [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// --- PAYROLL & M-PESA B2C DISBURSEMENT ---
app.get('/api/payments', async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT p.*, e.full_name, e.phone, e.job_title, e.base_salary AS gross_salary,
            TIMESTAMPDIFF(YEAR, e.hire_date, CURDATE()) AS years_worked,
            d.name AS department_name
            FROM payroll_payments p
            JOIN employees e ON p.employee_id = e.id
            LEFT JOIN departments d ON e.department_id = d.id
            ORDER BY p.paid_at DESC
        `);
        const enriched = rows.map(r => ({
            ...r,
            deductions: calculateKenyaPayroll(r.gross_salary)
        }));
        res.json(enriched);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/pay', async (req, res) => {
    try {
        const { employee_id, pay_month, amount_paid, payment_method } = req.body;
        const [[emp]] = await db.query('SELECT * FROM employees WHERE id = ?', [employee_id]);
        const [[settings]] = await db.query('SELECT * FROM business_settings WHERE id = 1');

        const payroll = calculateKenyaPayroll(amount_paid);
        let ref = 'TXN-' + Date.now();
        let status = 'Completed';

        if (settings && settings.mpesa_mode !== 'Manual Log' && settings.consumer_key && settings.consumer_secret) {
        const baseUrl = settings.mpesa_mode === 'Live' ? ['https://', 'api.safaricom.co.ke'].join('') : ['https://', 'sandbox.safaricom.co.ke'].join('');
            const auth = Buffer.from(`${settings.consumer_key}:${settings.consumer_secret}`).toString('base64');
            const tokenRes = await axios.get(`${baseUrl}/oauth/v1/generate?grant_type=client_credentials`, {
                headers: { Authorization: `Basic ${auth}` }
            });

            let formattedPhone = emp.phone.replace(/\s+/g, '');
            if (formattedPhone.startsWith('0')) formattedPhone = '254' + formattedPhone.slice(1);
            if (formattedPhone.startsWith('+')) formattedPhone = formattedPhone.slice(1);

            const b2cRes = await axios.post(`${baseUrl}/mpesa/b2c/v1/paymentrequest`, {
                InitiatorName: settings.initiator_name,
                SecurityCredential: settings.security_credential,
                CommandID: 'SalaryPayment',
                Amount: payroll.netPay,
                PartyA: settings.shortcode,
                PartyB: formattedPhone,
                Remarks: `${pay_month} Net Salary`,
                QueueTimeOutURL: 'https://example.com',ResultURL: 'https://example.com',
                Occasion: 'Payroll'
            }, {
                headers: { Authorization: `Bearer ${tokenRes.data.access_token}` }
            });

            ref = b2cRes.data.ConversationID || ref;
        }

        await db.query(
            'INSERT INTO payroll_payments (employee_id, pay_month, amount_paid, payment_method, transaction_ref, status) VALUES (?, ?, ?, ?, ?, ?)',
            [employee_id, pay_month, payroll.netPay, payment_method || 'M-Pesa', ref, status]
        );

        res.json({ success: true, transaction_ref: ref, mode: settings ? settings.mpesa_mode : 'Manual Log', netPay: payroll.netPay });
    } catch (err) {
        res.status(500).json({ error: err.response ? JSON.stringify(err.response.data) : err.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`StaffPay Pro running on http://localhost:${PORT}`));