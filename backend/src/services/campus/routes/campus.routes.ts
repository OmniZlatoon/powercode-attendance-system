import { Router } from 'express';
import { requireStaffRoles } from '../../identity/middleware/staff-auth.middleware';
import {
  createLectureHallController,
  createWifiConfigController,
  deleteLectureHallController,
  deleteWifiConfigController,
  getLectureHallController,
  getWifiConfigController,
  linkHallNetworkController,
  listLectureHallsController,
  listWifiConfigsController,
  unlinkHallNetworkController,
  updateLectureHallController,
  updateWifiConfigController,
} from '../controllers/campus.controller';

export const campusRoutes = Router();

const admins = requireStaffRoles('ADMIN', 'SUPER_ADMIN');

campusRoutes.get('/wifi-configs', admins, listWifiConfigsController);
campusRoutes.post('/wifi-configs', admins, createWifiConfigController);
campusRoutes.get('/wifi-configs/:wifi_config_id', admins, getWifiConfigController);
campusRoutes.patch('/wifi-configs/:wifi_config_id', admins, updateWifiConfigController);
campusRoutes.delete('/wifi-configs/:wifi_config_id', admins, deleteWifiConfigController);

campusRoutes.get(
  '/lecture-halls',
  requireStaffRoles('LECTURER', 'ADMIN', 'SUPER_ADMIN'),
  listLectureHallsController,
);
campusRoutes.post('/lecture-halls', admins, createLectureHallController);
campusRoutes.get('/lecture-halls/:hall_id', admins, getLectureHallController);
campusRoutes.patch('/lecture-halls/:hall_id', admins, updateLectureHallController);
campusRoutes.delete('/lecture-halls/:hall_id', admins, deleteLectureHallController);
campusRoutes.post(
  '/lecture-halls/:hall_id/networks/:wifi_config_id',
  admins,
  linkHallNetworkController,
);
campusRoutes.delete(
  '/lecture-halls/:hall_id/networks/:wifi_config_id',
  admins,
  unlinkHallNetworkController,
);
