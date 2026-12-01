# NestWealth (WealthTrack) – Full-Stack Personal Finance Management Application

A complete, production-ready, responsive personal finance management web application built with **React**, **Vite**, **Node.js**, **Express**, and **MongoDB Atlas**, faithfully reproducing the visual aesthetic and user experience of the reference dashboard design.

---

## 📸 Visual Design & Sections

The application reproduces all 8 sections from the reference specification:
1. **Login & Registration (Split-Screen)**:
   - Left hero brand with dark teal gradient (`#092F32` to `#064B43`), WealthTrack logo, motivational copy, and financial growth artwork (`🌱 💰 ↗`).
   - Right card with email, password with show/hide eye toggle, remember me checkbox, Google Sign-In, and sign-in button.
2. **Dashboard (Main Overview)**:
   - Dark navy sidebar (`#102A3D`) with emerald green active pill (`#10B981`).
   - Header with dynamic user greeting `"Good morning, Kapil 👋"` and date pill.
   - 4 Financial summary cards: **Total Income** (`₹ 42,500`), **Total Expenses** (`₹ 25,300`), **Total Savings** (`₹ 12,000`), and **Net Worth** (`₹ 2,35,000`).
   - 6-Month interactive **Wealth Growth** area chart using Recharts with smooth curved line and green gradient fill.
   - **Recent Transactions** widget with category icons and color indicators.
3. **Income & Expenses**:
   - Tab filters: *All Transactions*, *Income*, and *Expenses*.
   - Responsive transaction table with CRUD modals (Add, Edit, Delete).
   - Category badge cards: *Food & Dining*, *Transport*, *Rent*, *Utilities*, *Entertainment*, *Others*.
4. **Habit Tracker**:
   - Financial habits table with real-time status toggling (*Completed* / *Pending*) and streak counters.
   - Bottom motivational quote card: *"Discipline today builds the freedom you want tomorrow."* with sprout art.
5. **Savings Goals**:
   - Goal progress cards (*Emergency Fund*, *Vacation Trip*, *New Laptop*) with target amount, current savings, target date, and animated progress bars.
   - Quick deposit modal (`+ Add Money`) to add savings directly.
6. **Wealth Analytics**:
   - 3 Analytic tabs: *Net Worth*, *Income vs Expenses*, and *Asset Allocation*.
   - Donut chart with centered net worth amount and custom color legend.
   - Monthly financial breakdown comparison bars.
7. **Admin Panel**:
   - Role-Based Access Control (RBAC): restricted to administrators.
   - User management table with live search, status management (*Active* / *Inactive*), and pagination.
   - Platform health analytics and feedback inquiries.
8. **Settings**:
   - Profile management (name, email, preferred currency: INR).
   - Password change with validation.
9. **Responsive Mobile View**:
   - Mobile top navigation and floating bottom app bar (*Home*, *Transactions*, *Habits*, *Goals*, *Analytics*).

---

## 🛠️ Technology Stack

- **Frontend**:
  - React 18
  - Vite
  - JavaScript (ES Modules)
  - React Router DOM v6
  - Axios
  - Recharts (Interactive Financial Area & Donut Charts)
  - Lucide React (Clean financial icons)
  - Vanilla CSS3 (Custom design system with CSS custom properties)
- **Backend**:
  - Node.js & Express.js
  - MongoDB Atlas & Mongoose
  - JWT Authentication (`jsonwebtoken`)
  - Password hashing (`bcryptjs`)
  - CORS & Dotenv
- **Database**:
  - MongoDB Atlas (Database name: `wealthtrack`)

---

## 📁 Project Structure

```
nestwealth/
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── Sidebar.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── StatCard.jsx
│   │   │   ├── TransactionTable.jsx
│   │   │   ├── MobileNav.jsx
│   │   │   ├── Charts/
│   │   │   │   ├── WealthGrowthChart.jsx
│   │   │   │   └── AssetAllocationDonut.jsx
│   │   │   └── Common/
│   │   │       ├── Modal.jsx
│   │   │       └── EmptyState.jsx
│   │   ├── pages/
│   │   │   ├── Login.jsx
│   │   │   ├── Register.jsx
│   │   │   ├── Dashboard.jsx
│   │   │   ├── IncomeExpenses.jsx
│   │   │   ├── HabitTracker.jsx
│   │   │   ├── SavingsGoals.jsx
│   │   │   ├── WealthAnalytics.jsx
│   │   │   ├── AdminPanel.jsx
│   │   │   └── Settings.jsx
│   │   ├── context/
│   │   │   └── AuthContext.jsx
│   │   ├── services/
│   │   │   └── api.js
│   │   ├── utils/
│   │   │   └── formatters.js
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── index.css
│   ├── .env.example
│   ├── index.html
│   └── package.json
│
├── backend/
│   ├── config/
│   │   └── db.js
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── transactionController.js
│   │   ├── habitController.js
│   │   ├── goalController.js
│   │   ├── dashboardController.js
│   │   ├── analyticsController.js
│   │   ├── adminController.js
│   │   └── settingsController.js
│   ├── middleware/
│   │   ├── auth.js
│   │   ├── admin.js
│   │   └── errorHandler.js
│   ├── models/
│   │   ├── User.js
│   │   ├── Transaction.js
│   │   ├── Habit.js
│   │   └── SavingsGoal.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── transactionRoutes.js
│   │   ├── habitRoutes.js
│   │   ├── goalRoutes.js
│   │   ├── dashboardRoutes.js
│   │   ├── analyticsRoutes.js
│   │   ├── adminRoutes.js
│   │   └── settingsRoutes.js
│   ├── utils/
│   │   └── seed.js
│   ├── server.js
│   ├── .env.example
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## 🚀 Quick Start Guide

### 1. Backend Setup

```bash
cd backend
npm install
```

Configure `backend/.env`:
```env
PORT=5000
MONGO_URI=mongodb+srv://<username>:<password>@cluster0.wealthtrack.mongodb.net/wealthtrack?retryWrites=true&w=majority
DB_NAME=wealthtrack
JWT_SECRET=nestwealth_jwt_secret_production_key_387462
NODE_ENV=development
CLIENT_URL=http://localhost:5173
```

Optional: Seed realistic data matching the design screenshot:
```bash
npm run seed
```

Start the backend server:
```bash
npm start
# or for development mode:
npm run dev
```
Backend will run at: `http://localhost:5000`

---

### 2. Frontend Setup

In a new terminal window:
```bash
cd frontend
npm install
npm run dev
```
Frontend will run at: `http://localhost:5173`

---

## 🌐 API Endpoints Reference

### Authentication
- `POST /api/auth/register` – Register new account
- `POST /api/auth/login` – Login & receive JWT (supports `rememberMe`)
- `POST /api/auth/google` – Sign in / Sign up with Google ID token (`GOOGLE_CLIENT_ID`)
- `POST /api/auth/forgot-password` – Generate time-limited password reset token
- `POST /api/auth/reset-password` – Reset password using token
- `GET /api/auth/me` – Current user profile (Private)

### Transactions
- `GET /api/transactions` – List user transactions (supports `?type=income|expense`, `?category=`, `?startDate=`, `?endDate=`, `?search=`, `?page=&limit=`)
- `GET /api/transactions/export` – Export filtered transactions as CSV
- `POST /api/transactions` – Create transaction
- `PUT /api/transactions/:id` – Update transaction
- `DELETE /api/transactions/:id` – Delete transaction

### Budgets
- `GET /api/budgets` – List monthly category budgets with live spend progress (`?month=&year=`)
- `POST /api/budgets` – Create or update a monthly category budget
- `DELETE /api/budgets/:id` – Delete budget

### Daily & Monthly Planner
- `GET /api/planner/overview` – Daily stats, active goals, deadlines, and weekly completion overview
- `GET /api/planner/tasks` – List tasks filtered by date, range, status, category, or priority
- `POST /api/planner/tasks` – Create daily task (optionally linked to goal/milestone)
- `PUT /api/planner/tasks/:id` – Update task
- `PATCH /api/planner/tasks/:id/status` – Mark task Pending, Completed, or Skipped
- `PATCH /api/planner/tasks/:id/reschedule` – Reschedule task to a new date
- `DELETE /api/planner/tasks/:id` – Delete task
- `GET /api/planner/goals` – List monthly goals with milestones and task/measurable progress
- `POST /api/planner/goals/generate-plan` – Generate rule-based weekly milestones & daily tasks for review
- `POST /api/planner/goals` – Save monthly goal and confirmed milestones/tasks
- `PUT /api/planner/goals/:id` – Update monthly goal or measurable progress
- `DELETE /api/planner/goals/:id` – Delete monthly goal and milestones
- `POST /api/planner/goals/:goalId/milestones` – Add weekly milestone
- `PUT /api/planner/milestones/:id` – Update weekly milestone
- `DELETE /api/planner/milestones/:id` – Delete weekly milestone

### Feedback & Support
- `POST /api/feedback` – Submit feedback or support inquiry
- `GET /api/feedback/mine` – List current user's submitted tickets
- `GET /api/feedback` – List all feedback tickets (Admin only)
- `PUT /api/feedback/:id/status` – Update feedback ticket status (Admin only)

### Habit Tracker
- `GET /api/habits` – List habits
- `POST /api/habits` – Create new habit
- `PUT /api/habits/:id` – Update habit
- `PATCH /api/habits/:id/toggle` – Toggle status (Completed / Pending) & update streak
- `DELETE /api/habits/:id` – Delete habit

### Savings Goals
- `GET /api/goals` – List savings goals
- `POST /api/goals` – Create savings goal
- `PUT /api/goals/:id` – Update goal
- `PATCH /api/goals/:id/add-money` – Deposit funds into a goal
- `DELETE /api/goals/:id` – Delete goal

### Dashboard & Analytics
- `GET /api/dashboard/summary` – Summary card metrics & 6-month growth trend
- `GET /api/dashboard/recent-transactions` – Latest 5 transactions
- `GET /api/analytics/overview` – Income, expenses, and savings ratios
- `GET /api/analytics/net-worth` – Historical net worth trend
- `GET /api/analytics/asset-allocation` – Categorized asset allocation

### Admin
- `GET /api/admin/users` – User management table with search, status filter, and pagination (Admin only)
- `GET /api/admin/analytics` – Platform overview metrics (Admin only)
- `PUT /api/admin/users/:id/status` – Update user status (Admin only)
- `PUT /api/admin/users/:id/role` – Update user role (Admin only)
- `DELETE /api/admin/users/:id` – Delete user & records (Admin only)

### Settings
- `PUT /api/settings/profile` – Update full name, email, phone, avatar, currency
- `PUT /api/settings/preferences` – Update currency and notification preferences
- `PUT /api/settings/password` – Change password
- `POST /api/settings/account/delete` – Permanently delete current user account (Private)

---

## ☁️ Deployment Instructions

### Frontend (Render Static Site)
1. Push repository to GitHub.
2. In Render Dashboard, click **New +** -> **Static Site**.
3. Set **Root Directory** to `frontend`.
4. Build command: `npm install && npm run build`
5. Publish directory: `dist`
6. Add Environment Variable:
   - `VITE_API_URL` = `https://<your-backend-render-app>.onrender.com/api`

### Backend (Render Web Service)
1. In Render Dashboard, click **New +** -> **Web Service**.
2. Set **Root Directory** to `backend`.
3. Build command: `npm install`
4. Start command: `node server.js`
5. Add Environment Variables:
   - `PORT` = `5000`
   - `MONGO_URI` = `<Your MongoDB Atlas connection URI>`
   - `DB_NAME` = `wealthtrack`
   - `JWT_SECRET` = `<Your secure secret>`
   - `CLIENT_URL` = `https://<your-frontend-render-app>.onrender.com`
