CREATE DATABASE IF NOT EXISTS staffpay_db;
USE staffpay_db;

CREATE TABLE IF NOT EXISTS admins (
    id INT AUTO_INCREMENT PRIMARY KEY,
    business_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS business_settings (
    id INT PRIMARY KEY DEFAULT 1,
    mpesa_mode ENUM('Sandbox', 'Live', 'Manual Log') DEFAULT 'Manual Log',
    consumer_key VARCHAR(255) DEFAULT '',
    consumer_secret VARCHAR(255) DEFAULT '',
    shortcode VARCHAR(50) DEFAULT '',
    initiator_name VARCHAR(100) DEFAULT '',
    security_credential TEXT
);

INSERT IGNORE INTO business_settings (id, mpesa_mode) VALUES (1, 'Manual Log');

CREATE TABLE IF NOT EXISTS departments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    manager_name VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS employees (
    id INT AUTO_INCREMENT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    email VARCHAR(100),
    department_id INT,
    job_title VARCHAR(100),
    hire_date DATE NOT NULL,
    base_salary DECIMAL(10, 2) NOT NULL,
    status ENUM('Active', 'Inactive') DEFAULT 'Active',
    FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS payroll_payments (
    id INT AUTO_INCREMENT PRIMARY KEY,
    employee_id INT NOT NULL,
    pay_month VARCHAR(20) NOT NULL,
    amount_paid DECIMAL(10, 2) NOT NULL,
    payment_method ENUM('M-Pesa', 'Bank Transfer', 'Cash') DEFAULT 'M-Pesa',
    transaction_ref VARCHAR(100),
    status ENUM('Pending', 'Completed', 'Failed') DEFAULT 'Pending',
    paid_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (employee_id) REFERENCES employees(id) ON DELETE CASCADE
);