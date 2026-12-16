# QueueLess — Hospital Queue & Appointment Optimizer

> **“Stop making patients wait blindly.”**  
> Core loop: **Monitor → Predict → Optimize → Notify**

## Project Structure

- `backend/` — Node.js + Express + Mongoose + Socket.IO + JWT + Zod API server (separate `backend/.env` & `backend/.env.example`)
- `frontend/` — React + Vite + Tailwind CSS + React Router + Axios + Socket.IO client (separate `frontend/.env` & `frontend/.env.example`)

## Local Development

### 1. Backend
```bash
cd backend
cp .env.example .env   # or configure MONGO_URI / JWT_SECRET
npm install
npm run dev
```

### 2. Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

## Demo Accounts (Password: `Password@123`)
- **Patient**: `patient@queueless.hospital` (Token `GM-024`)
- **Receptionist**: `reception@queueless.hospital`
- **Doctor**: `dr.sharma@queueless.hospital`
- **Admin**: `admin@queueless.hospital`
- **Emergency Staff**: `emergency@queueless.hospital`
