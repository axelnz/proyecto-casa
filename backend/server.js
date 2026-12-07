const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
require('dotenv').config();
const { rateLimitKey } = require('./src/config/rateLimitKey');

const app = express();

// Middlewares globales y de Seguridad

// 1. Cabeceras de seguridad HTTP
app.use(helmet());

// 2. Configuración de CORS
const allowedOrigins = process.env.CORS_ORIGIN 
    ? process.env.CORS_ORIGIN.split(',').map(o => o.trim())
    : ['http://localhost:5173'];

const corsOptions = {
    origin: function (origin, callback) {
        // Permitir peticiones sin origin (como herramientas de testeo / Postman) o si están en la lista
        if (!origin || allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            callback(new Error('No permitido por CORS'));
        }
    },
    optionsSuccessStatus: 200 // para compatibilidad con navegadores antiguos
};
app.use(cors(corsOptions));

// Set only for the trusted proxy topology used by the deployment (never blindly true).
if (process.env.TRUST_PROXY) {
    const value = process.env.TRUST_PROXY;
    app.set('trust proxy', /^\d+$/.test(value) ? Number(value) : value);
}

// Independent limits: waiting for Supabase must not exhaust the login/API quota.
app.use('/api/system', require('./src/routes/systemRoutes')());

// 3. Rate Limiting: Limitar peticiones sin bloquear el uso normal de la SPA
const apiLimiter = rateLimit({
    keyGenerator: rateLimitKey,
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 1000, // Límite amplio para uso normal de la app
    message: { error: 'Demasiadas peticiones desde esta IP. Intenta nuevamente en 15 minutos.' }
});
const authLimiter = rateLimit({
    keyGenerator: rateLimitKey,
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 30, // Protección estricta contra fuerza bruta en login
    message: { error: 'Demasiados intentos de inicio de sesión. Intenta nuevamente en 15 minutos.' }
});
// Aplicar rate limiting solo a las rutas de la API
app.use('/api', apiLimiter);
app.use('/api/auth/login', authLimiter);

// 4. Parseo de body
app.use(express.json());

// Probar que el servidor vive
app.get('/', (req, res) => {
    res.json({ message: 'API de Finanzas Familiares (Proyecto Casa) funcionando 🟢' });
});

// Importación de rutas
app.use('/api/auth', require('./src/routes/authRoutes'));
app.use('/api/users', require('./src/routes/userRoutes'));
app.use('/api/months', require('./src/routes/monthRoutes'));
app.use('/api/expenses', require('./src/routes/expenseRoutes'));
app.use('/api/concepts', require('./src/routes/conceptRoutes'));
app.use('/api/loans', require('./src/routes/loanRoutes'));
app.use('/api/fund', require('./src/routes/fundRoutes'));


const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
    console.log(`🚀 Servidor backend corriendo en http://localhost:${PORT}`);
});
