import { Router } from 'express';
import companyMasterController from '../controllers/companyMasterController.js';
import authenticate from '../middlewares/authenticate.js';
import authorize from '../middlewares/authorize.js';

const router = Router();

router.get('/get-company-master-data', authenticate, authorize('admin'), companyMasterController.getCompanyMasterData);

export default router;
