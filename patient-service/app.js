const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const cors = require('cors');
const axios = require('axios');

const app = express();
const PORT = 3001;
const SECRET = "quickaid_patient_secret";
const NOTIFICATION_SERVICE = process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:3003';

app.use(cors());
app.use(express.json());

// =====================
// IN-MEMORY DATA STORE
// =====================

let patients = [];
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

// Register Patient
app.post('/patient/register', async (req, res) => {
    const { name, password, bloodGroup, allergies, conditions } = req.body;

    const existing = patients.find(p => p.name === name);
    if (existing) return res.status(400).json({ message: "Patient already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);

    const newPatient = {
        id: `P00${idCounter++}`,
        name,
        password: hashedPassword,
        bloodGroup,
        allergies: allergies || [],
        conditions: conditions || [],
        medicalHistory: [],
        currentMedications: []
    };

    patients.push(newPatient);

    res.status(201).json({
        message: "Patient registered successfully",
        patientId: newPatient.id
    });
});

// Login Patient
app.post('/patient/login', async (req, res) => {
    const { name, password } = req.body;

    const patient = patients.find(p => p.name === name);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    const valid = await bcrypt.compare(password, patient.password);
    if (!valid) return res.status(401).json({ message: "Invalid password" });

    const token = jwt.sign(
        { id: patient.id, name: patient.name },
        SECRET,
        { expiresIn: '1h' }
    );

    res.json({
        message: "Login successful",
        token,
        patientId: patient.id
    });
});

// =====================
// PUBLIC ROUTE
// =====================

// Emergency Endpoint - No token needed
app.get('/patient/:id/emergency', (req, res) => {
    const patient = patients.find(p => p.id === req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    const activeMeds = patient.currentMedications.filter(m => m.active);

    res.json({
        name: patient.name,
        bloodGroup: patient.bloodGroup,
        allergies: patient.allergies,
        conditions: patient.conditions,
        activeMedications: activeMeds
    });
});

// =====================
// PRIVATE ROUTES
// =====================

// Get Full Patient Record
app.get('/patient/:id/full', authenticateToken, async (req, res) => {
    const patient = patients.find(p => p.id === req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    let notifications = [];
    try {
        const notifResponse = await axios.get(
            `${NOTIFICATION_SERVICE}/notifications/${req.params.id}`
        );
        notifications = notifResponse.data.notifications;
    } catch (err) {
        notifications = [];
    }

    res.json({
        id: patient.id,
        name: patient.name,
        bloodGroup: patient.bloodGroup,
        allergies: patient.allergies,
        conditions: patient.conditions,
        medicalHistory: patient.medicalHistory,
        currentMedications: patient.currentMedications,
        notifications
    });
});

// =====================
// DOCTOR ACCESSIBLE ROUTES
// =====================

// Add Medical History Entry
app.post('/patient/:id/history', async (req, res) => {
    const patient = patients.find(p => p.id === req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    const { doctorName, note, prescription } = req.body;

    const entry = {
        date: new Date().toISOString(),
        doctorName,
        note,
        prescription
    };

    patient.medicalHistory.push(entry);

    try {
        await axios.post(`${NOTIFICATION_SERVICE}/notifications`, {
            patientId: req.params.id,
            message: `Dr. ${doctorName} added a new history entry`,
            type: "HISTORY_UPDATE"
        });
    } catch (err) {
        console.log("Notification service unavailable");
    }

    res.status(201).json({
        message: "Medical history updated",
        entry
    });
});

// Add Medication
app.post('/patient/:id/medication', async (req, res) => {
    const patient = patients.find(p => p.id === req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    const { name, dosage, frequency, doctorName } = req.body;

    const medication = {
        name,
        dosage,
        frequency,
        startedOn: new Date().toISOString(),
        active: true
    };

    patient.currentMedications.push(medication);

    try {
        await axios.post(`${NOTIFICATION_SERVICE}/notifications`, {
            patientId: req.params.id,
            message: `Dr. ${doctorName} added medication: ${name} ${dosage}`,
            type: "MEDICATION_ADDED"
        });
    } catch (err) {
        console.log("Notification service unavailable");
    }

    res.status(201).json({
        message: "Medication added",
        medication
    });
});

// Stop Medication
app.patch('/patient/:id/medication/stop', async (req, res) => {
    const patient = patients.find(p => p.id === req.params.id);
    if (!patient) return res.status(404).json({ message: "Patient not found" });

    const { medicationName, doctorName } = req.body;

    const med = patient.currentMedications.find(m => m.name === medicationName);
    if (!med) return res.status(404).json({ message: "Medication not found" });

    med.active = false;
    med.stoppedOn = new Date().toISOString();

    try {
        await axios.post(`${NOTIFICATION_SERVICE}/notifications`, {
            patientId: req.params.id,
            message: `Dr. ${doctorName} stopped medication: ${medicationName}`,
            type: "MEDICATION_STOPPED"
        });
    } catch (err) {
        console.log("Notification service unavailable");
    }

    res.json({
        message: "Medication stopped",
        medication: med
    });
});

// =====================
// START SERVER
// =====================

app.listen(PORT, () => {
    console.log(`🏥 Patient Service running on port ${PORT}`);
});