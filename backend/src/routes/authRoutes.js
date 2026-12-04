import { Router } from 'express';
import authController from '../controllers/authController.js';
import validate from '../middlewares/validate.js';
import { loginSchema } from '../middlewares/validations/authValidations.js';

// Accounts are never self-created: the owner is set up by the platform
// (seeds/seedUser.js) and staff users by the owner (Users module).
const router = Router();

router.post('/login', validate(loginSchema, 'body'), authController.login);
router.post('/refresh-token', authController.refreshToken);
router.post('/logout', authController.logout);
router.post('/logout-all', authController.logoutAll);

export default router;
