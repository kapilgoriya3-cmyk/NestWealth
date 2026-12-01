const express = require('express');
const router = express.Router();
const {
  getPlannerOverview,
  getTasks,
  createTask,
  updateTask,
  updateTaskStatus,
  rescheduleTask,
  deleteTask,
  getMonthlyGoals,
  generateGoalPlan,
  createMonthlyGoal,
  updateMonthlyGoal,
  deleteMonthlyGoal,
  createMilestone,
  updateMilestone,
  deleteMilestone,
} = require('../controllers/plannerController');
const { protect } = require('../middleware/auth');

router.use(protect);

// Overview
router.get('/overview', getPlannerOverview);

// Daily Tasks
router.route('/tasks')
  .get(getTasks)
  .post(createTask);

router.route('/tasks/:id')
  .put(updateTask)
  .delete(deleteTask);

router.patch('/tasks/:id/status', updateTaskStatus);
router.patch('/tasks/:id/reschedule', rescheduleTask);

// Monthly Goals & Plan Generation
router.post('/goals/generate-plan', generateGoalPlan);

router.route('/goals')
  .get(getMonthlyGoals)
  .post(createMonthlyGoal);

router.route('/goals/:id')
  .put(updateMonthlyGoal)
  .delete(deleteMonthlyGoal);

// Weekly Milestones
router.post('/goals/:goalId/milestones', createMilestone);
router.route('/milestones/:id')
  .put(updateMilestone)
  .delete(deleteMilestone);

module.exports = router;
