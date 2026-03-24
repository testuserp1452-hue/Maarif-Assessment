import express from 'express';
import { getCountries, getStatesByCountry, getCitiesByStateCode } from '../controllers/locationHierarchyController.js';

const router = express.Router();

router.get('/countries', getCountries);
router.get('/states/:country_code', getStatesByCountry);
router.get('/cities/:state_code', getCitiesByStateCode);

export default router;

