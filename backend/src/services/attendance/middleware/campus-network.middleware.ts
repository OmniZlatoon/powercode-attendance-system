import { isIP } from 'node:net';
import type { RequestHandler } from 'express';
import { pool } from '../../../db/pool';
import { HttpError } from '../../../middleware/http-error';
import { loadCampusWifiBaseline } from '../models/campus-baseline';
import { isIpWithinCampusNetwork } from '../models/campus-network.model';

export const requireCampusNetworkForOfflineSync: RequestHandler = async (
  request,
  _response,
  next,
) => {
  if (request.body?.sync_mode !== 'OFFLINE_CAMPUS_SYNC') {
    next();
    return;
  }

  const baseline = await loadCampusWifiBaseline(pool);
  if (baseline.networks.length === 0) {
    throw new HttpError(
      503,
      'CAMPUS_BASELINE_NOT_CONFIGURED',
      'Campus network verification is unavailable until an administrator configures a campus Wi-Fi network.',
    );
  }
  const clientIp = request.ip;
  if (!clientIp || !isIP(clientIp)) {
    throw new HttpError(
      403,
      'CAMPUS_SOURCE_IP_UNAVAILABLE',
      'The server could not verify the source network for this offline sync.',
    );
  }

  if (!(await isIpWithinCampusNetwork(clientIp, baseline))) {
    throw new HttpError(
      403,
      'CAMPUS_NETWORK_REQUIRED',
      'Offline attendance sync is accepted only from the approved campus network.',
    );
  }

  next();
};
