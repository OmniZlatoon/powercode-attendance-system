import type { RequestHandler, Response } from 'express';
import { HttpError } from '../../../middleware/http-error';
import {
  createLectureHall,
  deleteLectureHall,
  getLectureHall,
  linkHallNetwork,
  listActiveLectureHallOptions,
  listLectureHalls,
  unlinkHallNetwork,
  updateLectureHall,
} from '../models/lecture-halls.model';
import {
  createWifiConfig,
  deleteWifiConfig,
  getWifiConfig,
  listWifiConfigs,
  updateWifiConfig,
  type WifiConfig,
  type WifiConfigWriteError,
} from '../models/wifi-configs.model';
import {
  parseLectureHallCreate,
  parseLectureHallUpdate,
  parsePathId,
  parseWifiConfigCreate,
  parseWifiConfigUpdate,
} from './campus-input';

function staffPrincipal(response: Response): { staff_id: string; role: string } {
  const principal = response.locals.staffPrincipal as { staff_id?: unknown; role?: unknown } | undefined;
  if (typeof principal?.staff_id !== 'string' || typeof principal.role !== 'string') {
    throw new HttpError(401, 'AUTHENTICATION_REQUIRED', 'A valid staff token is required.');
  }
  return { staff_id: principal.staff_id, role: principal.role };
}

const hallId = (value: unknown) => parsePathId(value, 'INVALID_HALL_ID', 'lecture hall ID');
const wifiId = (value: unknown) => parsePathId(value, 'INVALID_WIFI_CONFIG_ID', 'Wi-Fi config ID');

function hallNotFound(): never {
  throw new HttpError(404, 'LECTURE_HALL_NOT_FOUND', 'The lecture hall was not found.');
}

function wifiNotFound(): never {
  throw new HttpError(404, 'WIFI_CONFIG_NOT_FOUND', 'The Wi-Fi config was not found.');
}

function hallNameConflict(): never {
  throw new HttpError(409, 'LECTURE_HALL_NAME_EXISTS', 'A lecture hall with this name already exists.');
}

function wifiWriteResult(result: WifiConfig | WifiConfigWriteError): WifiConfig {
  if (result === 'NOT_FOUND') wifiNotFound();
  if (result === 'BSSID_CONFLICT') {
    throw new HttpError(
      409,
      'BSSID_ALREADY_CONFIGURED',
      'One of these access points already belongs to another Wi-Fi config.',
    );
  }
  if (result === 'INVALID_CIDR') {
    throw new HttpError(
      400,
      'INVALID_CIDR',
      'An address range is invalid. Use the network address, e.g. 192.168.1.0/24, not 192.168.1.5/24.',
    );
  }
  return result;
}

// ---- Wi-Fi configs (ADMIN, SUPER_ADMIN) ----

export const listWifiConfigsController: RequestHandler = async (_request, response) => {
  response.set('Cache-Control', 'no-store').status(200).json({ data: await listWifiConfigs() });
};

export const getWifiConfigController: RequestHandler = async (request, response) => {
  const config = await getWifiConfig(wifiId(request.params.wifi_config_id));
  if (!config) wifiNotFound();
  response.set('Cache-Control', 'no-store').status(200).json({ wifi_config: config });
};

export const createWifiConfigController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const input = parseWifiConfigCreate(request.body);
  const config = wifiWriteResult(await createWifiConfig(input, principal.staff_id));
  response.status(201).json({ wifi_config: config });
};

export const updateWifiConfigController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const id = wifiId(request.params.wifi_config_id);
  const changes = parseWifiConfigUpdate(request.body);
  const config = wifiWriteResult(await updateWifiConfig(id, changes, principal.staff_id));
  response.status(200).json({ wifi_config: config });
};

export const deleteWifiConfigController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const result = await deleteWifiConfig(wifiId(request.params.wifi_config_id), principal.staff_id);
  if (result === 'NOT_FOUND') wifiNotFound();
  response.status(200).json(result);
};

// ---- Lecture halls ----

/**
 * Lecturers get the active halls to choose from (name and radius only);
 * ADMIN and SUPER_ADMIN get every hall with its location and networks.
 */
export const listLectureHallsController: RequestHandler = async (_request, response) => {
  const principal = staffPrincipal(response);
  const data =
    principal.role === 'LECTURER'
      ? await listActiveLectureHallOptions()
      : await listLectureHalls();
  response.set('Cache-Control', 'no-store').status(200).json({ data });
};

export const getLectureHallController: RequestHandler = async (request, response) => {
  const hall = await getLectureHall(hallId(request.params.hall_id));
  if (!hall) hallNotFound();
  response.set('Cache-Control', 'no-store').status(200).json({ lecture_hall: hall });
};

export const createLectureHallController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const input = parseLectureHallCreate(request.body);
  const result = await createLectureHall(input, principal.staff_id);
  if (result === 'NAME_CONFLICT') hallNameConflict();
  if (result === 'WIFI_CONFIG_NOT_FOUND') {
    throw new HttpError(
      422,
      'WIFI_CONFIG_NOT_FOUND',
      'One or more wifi_config_ids do not exist.',
    );
  }
  response.status(201).json({ lecture_hall: result });
};

export const updateLectureHallController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const id = hallId(request.params.hall_id);
  const changes = parseLectureHallUpdate(request.body);
  const result = await updateLectureHall(id, changes, principal.staff_id);
  if (result === 'NOT_FOUND') hallNotFound();
  if (result === 'NAME_CONFLICT') hallNameConflict();
  response.status(200).json({ lecture_hall: result });
};

export const deleteLectureHallController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const result = await deleteLectureHall(hallId(request.params.hall_id), principal.staff_id);
  if (result === 'NOT_FOUND') hallNotFound();
  if (result === 'HAS_SESSIONS') {
    throw new HttpError(
      409,
      'LECTURE_HALL_HAS_SESSIONS',
      'Sessions were opened in this hall, so it cannot be deleted. Set is_active to false instead.',
    );
  }
  response.status(200).json(result);
};

export const linkHallNetworkController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const hall = hallId(request.params.hall_id);
  const wifi = wifiId(request.params.wifi_config_id);
  const result = await linkHallNetwork(hall, wifi, principal.staff_id);
  if (result === 'NOT_FOUND') {
    throw new HttpError(
      404,
      'HALL_OR_WIFI_CONFIG_NOT_FOUND',
      'The lecture hall or Wi-Fi config was not found.',
    );
  }
  response
    .status(result === 'CREATED' ? 201 : 200)
    .json({ link: { hall_id: hall, wifi_config_id: wifi } });
};

export const unlinkHallNetworkController: RequestHandler = async (request, response) => {
  const principal = staffPrincipal(response);
  const hall = hallId(request.params.hall_id);
  const wifi = wifiId(request.params.wifi_config_id);
  if (!(await unlinkHallNetwork(hall, wifi, principal.staff_id))) {
    throw new HttpError(404, 'LINK_NOT_FOUND', 'This network is not linked to this lecture hall.');
  }
  response.status(200).json({ link: { hall_id: hall, wifi_config_id: wifi } });
};
