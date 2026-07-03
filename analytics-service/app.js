const express = require('express');
const cors = require('cors');

const app = express();
const PORT = 3003;

app.use(cors());
app.use(express.json());

// =====================
// IN-MEMORY DATA STORE
// =====================

let vitalsData = {};

// =====================
// HELPER FUNCTIONS
// =====================

function analyzeTrends(vitals) {
    const trends = {};
    
    if (vitals.length === 0) return trends;

    // Analyze Blood Pressure
    const bpReadings = vitals
        .filter(v => v.bloodPressure)
        .map(v => parseInt(v.bloodPressure.split('/')[0]));
    
    if (bpReadings.length >= 2) {
        const latest = bpReadings[bpReadings.length - 1];
        const previous = bpReadings[bpReadings.length - 2];
        if (latest > previous) {
            trends.bloodPressure = { status: "Increasing ⚠️", latest: vitals[vitals.length - 1].bloodPressure };
        } else if (latest < previous) {
            trends.bloodPressure = { status: "Decreasing ✅", latest: vitals[vitals.length - 1].bloodPressure };
        } else {
            trends.bloodPressure = { status: "Stable ✅", latest: vitals[vitals.length - 1].bloodPressure };
        }
    }

    // Analyze Sugar Level
    const sugarReadings = vitals
        .filter(v => v.sugarLevel)
        .map(v => parseInt(v.sugarLevel));
    
    if (sugarReadings.length >= 2) {
        const latest = sugarReadings[sugarReadings.length - 1];
        const previous = sugarReadings[sugarReadings.length - 2];
        if (latest > previous) {
            trends.sugarLevel = { status: "Increasing ⚠️", latest: `${latest} mg/dL` };
        } else if (latest < previous) {
            trends.sugarLevel = { status: "Decreasing ✅", latest: `${latest} mg/dL` };
        } else {
            trends.sugarLevel = { status: "Stable ✅", latest: `${latest} mg/dL` };
        }
    }

    // Analyze Weight
    const weightReadings = vitals
        .filter(v => v.weight)
        .map(v => parseFloat(v.weight));
    
    if (weightReadings.length >= 2) {
        const latest = weightReadings[weightReadings.length - 1];
        const previous = weightReadings[weightReadings.length - 2];
        if (latest > previous) {
            trends.weight = { status: "Increasing ⚠️", latest: `${latest} kg` };
        } else if (latest < previous) {
            trends.weight = { status: "Decreasing ✅", latest: `${latest} kg` };
        } else {
            trends.weight = { status: "Stable ✅", latest: `${latest} kg` };
        }
    }

    return trends;
}

function generateDietInsights(vitals) {
    if (vitals.length === 0) return ["No vitals recorded yet"];

    const latest = vitals[vitals.length - 1];
    const insights = [];
    const dietPlan = [];

    // Blood Pressure Rules
    if (latest.bloodPressure) {
        const systolic = parseInt(latest.bloodPressure.split('/')[0]);
        
        if (systolic > 140) {
            insights.push("🔴 High BP detected — immediate attention needed");
            dietPlan.push("Strictly avoid salt, pickles, papad and namkeen");
            dietPlan.push("Include banana, spinach and garlic in daily diet");
            dietPlan.push("Avoid processed and fried foods completely");
            dietPlan.push("Drink coconut water daily — natural BP controller");
        } else if (systolic > 130) {
            insights.push("🟡 BP slightly elevated — monitor closely");
            dietPlan.push("Reduce sodium intake — avoid pickles and papad");
            dietPlan.push("Include leafy greens like spinach and methi");
            dietPlan.push("Avoid caffeine and alcohol");
        } else {
            insights.push("🟢 BP is normal");
        }
    }

    // Sugar Level Rules
    if (latest.sugarLevel) {
        const sugar = parseInt(latest.sugarLevel);
        
        if (sugar > 200) {
            insights.push("🔴 Very high sugar levels — urgent care needed");
            dietPlan.push("Completely avoid sugar, sweets and maida");
            dietPlan.push("Include bitter gourd (karela) juice daily");
            dietPlan.push("Replace rice with brown rice or roti");
            dietPlan.push("Include fenugreek seeds (methi) in diet");
            dietPlan.push("Eat small meals every 3 hours — avoid skipping meals");
        } else if (sugar > 140) {
            insights.push("🟡 Sugar levels above normal — needs attention");
            dietPlan.push("Reduce rice intake — switch to roti at night");
            dietPlan.push("Include karela and jamun in diet");
            dietPlan.push("Avoid fruit juices — eat whole fruits instead");
            dietPlan.push("Walk 30 minutes daily after meals");
        } else {
            insights.push("🟢 Sugar levels are normal");
        }
    }

    // Weight Rules
    if (latest.weight) {
        const weight = parseFloat(latest.weight);
        const weightReadings = vitals.map(v => parseFloat(v.weight)).filter(w => !isNaN(w));
        
        if (weightReadings.length >= 3) {
            const increasing = weightReadings[weightReadings.length - 1] > weightReadings[0];
            if (increasing) {
                insights.push("🟡 Weight is gradually increasing");
                dietPlan.push("Replace fried snacks with fruits and nuts");
                dietPlan.push("Drink 3 litres of water daily");
                dietPlan.push("Avoid eating after 8pm");
                dietPlan.push("Include 45 minutes of physical activity daily");
            }
        }

        if (weight > 90) {
            insights.push("🔴 Weight above healthy range");
            dietPlan.push("Consult a nutritionist for a personalized diet plan");
            dietPlan.push("Avoid all deep fried foods");
            dietPlan.push("Switch to low fat dairy products");
        }
    }

    // General recommendations always included
    dietPlan.push("Drink at least 8 glasses of water daily");
    dietPlan.push("Include seasonal fruits and vegetables in every meal");
    dietPlan.push("Avoid processed and packaged foods");

    // Overall status
    const hasRed = insights.some(i => i.includes("🔴"));
    const hasYellow = insights.some(i => i.includes("🟡"));
    
    let overallStatus;
    if (hasRed) overallStatus = "🔴 Needs Immediate Attention";
    else if (hasYellow) overallStatus = "🟡 Needs Monitoring";
    else overallStatus = "🟢 Healthy";

    return { insights, dietPlan, overallStatus };
}

// =====================
// ROUTES
// =====================

// Log Vitals (called by doctor service)
app.post('/analytics/vitals', (req, res) => {
    const { patientId, bloodPressure, sugarLevel, weight, doctorName } = req.body;

    if (!patientId) {
        return res.status(400).json({ message: "patientId is required" });
    }

    if (!vitalsData[patientId]) {
        vitalsData[patientId] = [];
    }

    const entry = {
        date: new Date().toISOString(),
        doctorName,
        bloodPressure,
        sugarLevel,
        weight
    };

    vitalsData[patientId].push(entry);

    res.status(201).json({
        message: "Vitals logged successfully",
        entry
    });
});

// Get Vitals History
app.get('/analytics/vitals/:patientId', (req, res) => {
    const vitals = vitalsData[req.params.patientId] || [];

    res.json({
        patientId: req.params.patientId,
        totalRecords: vitals.length,
        vitals
    });
});

// Get Health Trends + Diet Insights
app.get('/analytics/insights/:patientId', (req, res) => {
    const vitals = vitalsData[req.params.patientId] || [];

    if (vitals.length === 0) {
        return res.json({
            message: "No vitals recorded yet",
            trends: {},
            insights: [],
            dietPlan: [],
            overallStatus: "No data"
        });
    }

    const trends = analyzeTrends(vitals);
    const { insights, dietPlan, overallStatus } = generateDietInsights(vitals);

    res.json({
        patientId: req.params.patientId,
        lastUpdated: vitals[vitals.length - 1].date,
        trends,
        healthInsights: insights,
        dietPlan,
        overallStatus
    });
});

// Health Check
app.get('/health', (req, res) => {
    res.json({
        status: "Analytics Service is running",
        port: PORT
    });
});

// =====================
// START SERVER
// =====================

app.listen(PORT, () => {
    console.log(`Analytics Service running on port ${PORT}`);
});