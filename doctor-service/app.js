const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3002;
const SECRET = "quickaid_doctor_secret";

const PATIENT_SERVICE = process.env.PATIENT_SERVICE_URL || 'http://localhost:3001';
const ANALYTICS_SERVICE = process.env.ANALYTICS_SERVICE_URL || 'http://localhost:3003';

app.use(cors());
app.use(express.json());

// =====================
// IN-MEMORY DATA STORE
// =====================

let doctors = [];
let idCounter = 1;

// =====================
// MIDDLEWARE
// =====================

function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    if (!token) return res.status(401).json({ message: "Token required" });
    jwt.verify(token, SECRET, (err, user) => {
        if (err) return res.status(403).json({ message: "Invalid token" });
        req.user = user;
        next();
    });
}

// =====================
// AUTH ROUTES
// =====================

// Register Doctor
app.post('/doctor/register', async (req, res) => {
    const { name, password, speciality, hospital } = req.body;

    const existing = doctors.find(d => d.name === name);
    if (existing) return res.status(400).json({ message: "Doctor already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);

    const newDoctor = {
        id: `D00${idCounter++}`,
        name,
        password: hashedPassword,
        speciality,
        hospital
    };

    doctors.push(newDoctor);

    res.status(201).json({
        message: "Doctor registered successfully",
        doctorId: newDoctor.id
    });
});

// Login Doctor
app.post('/doctor/login', async (req, res) => {
    const { name, password } = req.body;

    const doctor = doctors.find(d => d.name === name);
    if (!doctor) return res.status(404).json({ message: "Doctor not found" });

    const valid = await bcrypt.compare(password, doctor.password);
    if (!valid) return res.status(401).json({ message: "Invalid password" });

    const token = jwt.sign(
        { 
            id: doctor.id, 
            name: doctor.name,
            speciality: doctor.speciality,
            hospital: doctor.hospital 
        },
        SECRET,
        { expiresIn: '1h' }
    );

    res.json({
        message: "Login successful",
        token,
        doctorId: doctor.id
    });
});

// =====================
// DOCTOR ROUTES
// =====================

// View Patient Emergency Info
app.get('/doctor/patient/:patientId/emergency', authenticateToken, async (req, res) => {
    try {
        const response = await axios.get(
            `${PATIENT_SERVICE}/patient/${req.params.patientId}/emergency`
        );

        res.json({
            patientInfo: response.data,
            accessedBy: req.user.name,
            hospital: req.user.hospital,
            accessedAt: new Date().toISOString()
        });

    } catch (err) {
        res.status(500).json({ 
            message: "Could not fetch patient data", 
            error: err.message 
        });
    }
});

// Add History Entry
app.post('/doctor/patient/:patientId/history', authenticateToken, async (req, res) => {
    try {
        const { note, prescription } = req.body;

        const response = await axios.post(
            `${PATIENT_SERVICE}/patient/${req.params.patientId}/history`,
            {
                doctorName: req.user.name,
                note,
                prescription
            }
        );

        res.status(201).json({
            message: "History added successfully",
            entry: response.data.entry
        });

    } catch (err) {
        res.status(500).json({ 
            message: "Could not update history", 
            error: err.message 
        });
    }
});

// Add Medication
app.post('/doctor/patient/:patientId/medication', authenticateToken, async (req, res) => {
    try {
        const { name, dosage, frequency } = req.body;

        const response = await axios.post(
            `${PATIENT_SERVICE}/patient/${req.params.patientId}/medication`,
            {
                name,
                dosage,
                frequency,
                doctorName: req.user.name
            }
        );

        res.status(201).json({
            message: "Medication added successfully",
            medication: response.data.medication
        });

    } catch (err) {
        res.status(500).json({ 
            message: "Could not add medication", 
            error: err.message 
        });
    }
});

// Stop Medication
app.patch('/doctor/patient/:patientId/medication/stop', authenticateToken, async (req, res) => {
    try {
        const { medicationName } = req.body;

        const response = await axios.patch(
            `${PATIENT_SERVICE}/patient/${req.params.patientId}/medication/stop`,
            {
                medicationName,
                doctorName: req.user.name
            }
        );

        res.json({
            message: "Medication stopped successfully",
            medication: response.data.medication
        });

    } catch (err) {
        res.status(500).json({ 
            message: "Could not stop medication", 
            error: err.message 
        });
    }
});

// View Patient Notifications
app.get('/doctor/patient/:patientId/notifications', authenticateToken, async (req, res) => {
    try {
        const response = await axios.get(
            `${NOTIFICATION_SERVICE}/notifications/${req.params.patientId}`
        );

        res.json({
            patientId: req.params.patientId,
            notifications: response.data.notifications,
            accessedBy: req.user.name
        });

    } catch (err) {
        res.status(500).json({ 
            message: "Could not fetch notifications", 
            error: err.message 
        });
    }
});
// Log Patient Vitals
app.post('/doctor/patient/:patientId/vitals', authenticateToken, async (req, res) => {
    try {
        const { bloodPressure, sugarLevel, weight } = req.body;

        const response = await axios.post(
            `${ANALYTICS_SERVICE}/analytics/vitals`,
            {
                patientId: req.params.patientId,
                bloodPressure,
                sugarLevel,
                weight,
                doctorName: req.user.name
            }
        );

        res.status(201).json({
            message: "Vitals logged successfully",
            entry: response.data.entry
        });

    } catch (err) {
        res.status(500).json({
            message: "Could not log vitals",
            error: err.message
        });
    }
});

// Get Patient Health Insights
app.get('/doctor/patient/:patientId/insights', authenticateToken, async (req, res) => {
    try {
        const response = await axios.get(
            `${ANALYTICS_SERVICE}/analytics/insights/${req.params.patientId}`
        );

        res.json(response.data);

    } catch (err) {
        res.status(500).json({
            message: "Could not fetch insights",
            error: err.message
        });
    }
});

// =====================
// START SERVER
// =====================

app.listen(PORT, () => {
    console.log(`👨‍⚕️ Doctor Service running on port ${PORT}`);
});