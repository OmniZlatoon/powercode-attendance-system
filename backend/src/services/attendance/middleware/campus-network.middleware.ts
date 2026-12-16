import { isIP } from 'node:net';
import type { RequestHandler } from 'express';
import { HttpError } from '../../../middleware/http-error';
import { isIpWithinCampusNetwork } from '../models/campus-network.model';
import { requireCampusWifiBaseline } from '../models/campus-baseline';

export const requireCampusNetworkForOfflineSync: RequestHandler = async (
  request,
  _response,
  next,
) => {
  if (request.body?.sync_mode !== 'OFFLINE_CAMPUS_SYNC') {
    next();
    return;
  }

  const baseline = requireCampusWifiBaseline();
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
