const errorResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiError' } } },
});

const jsonResponse = (description: string, schema: string) => ({
  description,
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } },
});

const jsonBody = (schema: string) => ({
  required: true,
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${schema}` } } },
});

const idSchema = { type: 'string', pattern: '^[1-9][0-9]*$' };

const hallIdParameter = {
  name: 'hall_id',
  in: 'path',
  required: true,
  description: 'Lecture hall ID from `GET /lecture-halls`.',
  schema: { ...idSchema, example: '1' },
};

const wifiIdParameter = {
  name: 'wifi_config_id',
  in: 'path',
  required: true,
  description: 'Wi-Fi config ID from `GET /wifi-configs`.',
  schema: { ...idSchema, example: '1' },
};

const adminAccess = {
  security: [{ bearerAuth: [] }],
  'x-required-access': 'ADMIN_OR_SUPER_ADMIN',
  'x-implementation-status': 'implemented',
};

const standardErrors = {
  '401': errorResponse('A valid staff bearer token is required.'),
  '403': errorResponse('ADMIN or SUPER_ADMIN access is required.'),
};

const ssid = {
  type: 'string',
  minLength: 1,
  maxLength: 32,
  description: 'Network name exactly as phones show it (1-32 bytes). Leading and trailing spaces are removed.',
  example: 'Campus WiFi',
};
const bssids = {
  type: 'array',
  minItems: 1,
  maxItems: 64,
  uniqueItems: true,
  description:
    'Access-point MAC addresses for this network. Stored in lower case. An address can belong to only one Wi-Fi config.',
  items: {
    type: 'string',
    pattern: '^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$',
    example: '02:11:22:33:44:55',
  },
};
const cidrs = {
  type: 'array',
  minItems: 1,
  maxItems: 64,
  description:
    'Address ranges the network gives out, as network addresses (`192.168.1.0/24`, not `192.168.1.5/24`). A prefix of /0 is refused.',
  items: { type: 'string', example: '192.168.1.0/24' },
};
const latitude = {
  type: 'number',
  minimum: -90,
  maximum: 90,
  description: 'Centre of the hall, measured with a phone. Stored to 6 decimal places (about 0.1 m).',
  example: 4.153412,
};
const longitude = {
  type: 'number',
  minimum: -180,
  maximum: 180,
  description: 'Centre of the hall, measured with a phone. Stored to 6 decimal places.',
  example: 9.242318,
};
const radius = {
  type: 'integer',
  minimum: 10,
  maximum: 50,
  description:
    'Geofence radius in metres. For a rectangular hall use half its diagonal: ½·√(length² + width²). A check-in is inside when its distance to the centre is at most this.',
  example: 13,
};
const timestamps = {
  created_at: { type: 'string', format: 'date-time' },
  updated_at: { type: 'string', format: 'date-time' },
};

export const campusOpenApiSchemas = {
  WifiConfig: {
    type: 'object',
    additionalProperties: false,
    required: ['id', 'ssid', 'bssids', 'cidrs', 'is_active', 'lecture_hall_ids', 'created_at', 'updated_at'],
    properties: {
      id: idSchema,
      ssid,
      bssids,
      cidrs,
      is_active: { type: 'boolean' },
      lecture_hall_ids: { type: 'array', items: idSchema, description: 'Halls this network serves.' },
      ...timestamps,
    },
  },
  WifiConfigCreateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['ssid', 'bssids', 'cidrs'],
    properties: { ssid, bssids, cidrs, is_active: { type: 'boolean', default: true } },
  },
  WifiConfigUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    description: 'Send at least one field. A list replaces the stored list.',
    properties: { ssid, bssids, cidrs, is_active: { type: 'boolean' } },
  },
  WifiConfigResponse: {
    type: 'object',
    required: ['wifi_config'],
    properties: { wifi_config: { $ref: '#/components/schemas/WifiConfig' } },
  },
  WifiConfigList: {
    type: 'object',
    required: ['data'],
    properties: { data: { type: 'array', items: { $ref: '#/components/schemas/WifiConfig' } } },
  },
  WifiConfigDeleteResponse: {
    type: 'object',
    required: ['wifi_config', 'removed_hall_links'],
    properties: {
      wifi_config: { $ref: '#/components/schemas/WifiConfig' },
      removed_hall_links: { type: 'integer', minimum: 0 },
    },
  },
  LectureHall: {
    type: 'object',
    additionalProperties: false,
    required: [
      'id',
      'hall_name',
      'latitude',
      'longitude',
      'geofence_radius_m',
      'is_active',
      'networks',
      'created_at',
      'updated_at',
    ],
    properties: {
      id: idSchema,
      hall_name: { type: 'string', example: 'Hall A' },
      latitude,
      longitude,
      geofence_radius_m: radius,
      is_active: { type: 'boolean' },
      networks: {
        type: 'array',
        description: 'Wi-Fi configs linked to this hall.',
        items: {
          type: 'object',
          required: ['id', 'ssid', 'is_active'],
          properties: { id: idSchema, ssid: { type: 'string' }, is_active: { type: 'boolean' } },
        },
      },
      ...timestamps,
    },
  },
  LectureHallOption: {
    type: 'object',
    additionalProperties: false,
    description: 'What a lecturer sees when choosing a hall.',
    required: ['id', 'hall_name', 'geofence_radius_m'],
    properties: { id: idSchema, hall_name: { type: 'string' }, geofence_radius_m: { type: 'integer' } },
  },
  LectureHallCreateRequest: {
    type: 'object',
    additionalProperties: false,
    required: ['hall_name', 'latitude', 'longitude', 'geofence_radius_m'],
    properties: {
      hall_name: { type: 'string', minLength: 1, maxLength: 120, example: 'Hall A', description: 'Unique, ignoring capitals.' },
      latitude,
      longitude,
      geofence_radius_m: radius,
      is_active: { type: 'boolean', default: true },
      wifi_config_ids: {
        type: 'array',
        maxItems: 64,
        items: idSchema,
        description: 'Optional networks to link now. More can be linked later.',
      },
    },
  },
  LectureHallUpdateRequest: {
    type: 'object',
    additionalProperties: false,
    minProperties: 1,
    description:
      'Send at least one field. Sessions already opened keep the values they were opened with. Manage networks with the link endpoints.',
    properties: {
      hall_name: { type: 'string', minLength: 1, maxLength: 120 },
      latitude,
      longitude,
      geofence_radius_m: radius,
      is_active: { type: 'boolean', description: 'false hides the hall from lecturers.' },
    },
  },
  LectureHallResponse: {
    type: 'object',
    required: ['lecture_hall'],
    properties: { lecture_hall: { $ref: '#/components/schemas/LectureHall' } },
  },
  LectureHallList: {
    type: 'object',
    required: ['data'],
    description: 'ADMIN and SUPER_ADMIN receive `LectureHall` items; LECTURER receives active `LectureHallOption` items.',
    properties: {
      data: {
        type: 'array',
        items: {
          oneOf: [
            { $ref: '#/components/schemas/LectureHall' },
            { $ref: '#/components/schemas/LectureHallOption' },
          ],
        },
      },
    },
  },
  LectureHallDeleteResponse: {
    type: 'object',
    required: ['lecture_hall', 'removed_network_links'],
    properties: {
      lecture_hall: { $ref: '#/components/schemas/LectureHall' },
      removed_network_links: { type: 'integer', minimum: 0 },
    },
  },
  HallNetworkLinkResponse: {
    type: 'object',
    required: ['link'],
    properties: {
      link: {
        type: 'object',
        required: ['hall_id', 'wifi_config_id'],
        properties: { hall_id: idSchema, wifi_config_id: idSchema },
      },
    },
  },
};

export const campusOpenApiPaths = {
  '/wifi-configs': {
    get: {
      tags: ['Campus'],
      operationId: 'listWifiConfigs',
      summary: 'List campus Wi-Fi networks',
      ...adminAccess,
      responses: { '200': jsonResponse('Wi-Fi configs, by SSID.', 'WifiConfigList'), ...standardErrors },
    },
    post: {
      tags: ['Campus'],
      operationId: 'createWifiConfig',
      summary: 'Add a campus Wi-Fi network',
      description:
        'Adds an approved network. No Wi-Fi password is stored. Link it to halls with `POST /lecture-halls/{hall_id}/networks/{wifi_config_id}`. Audited as `WIFI_CONFIG_CREATE`.',
      ...adminAccess,
      requestBody: jsonBody('WifiConfigCreateRequest'),
      responses: {
        '201': jsonResponse('Wi-Fi config created.', 'WifiConfigResponse'),
        '400': errorResponse('`INVALID_REQUEST` or `INVALID_CIDR`.'),
        ...standardErrors,
        '409': errorResponse('`BSSID_ALREADY_CONFIGURED`: an access point belongs to another Wi-Fi config.'),
      },
    },
  },
  '/wifi-configs/{wifi_config_id}': {
    get: {
      tags: ['Campus'],
      operationId: 'getWifiConfig',
      summary: 'Get a campus Wi-Fi network',
      ...adminAccess,
      parameters: [wifiIdParameter],
      responses: {
        '200': jsonResponse('Wi-Fi config returned.', 'WifiConfigResponse'),
        '400': errorResponse('`INVALID_WIFI_CONFIG_ID`.'),
        ...standardErrors,
        '404': errorResponse('`WIFI_CONFIG_NOT_FOUND`.'),
      },
    },
    patch: {
      tags: ['Campus'],
      operationId: 'updateWifiConfig',
      summary: 'Update a campus Wi-Fi network',
      description:
        'Takes effect for the next check-in in every hall linked to this network. Setting `is_active` to false stops the network being accepted. Audited as `WIFI_CONFIG_UPDATE`.',
      ...adminAccess,
      parameters: [wifiIdParameter],
      requestBody: jsonBody('WifiConfigUpdateRequest'),
      responses: {
        '200': jsonResponse('Wi-Fi config updated.', 'WifiConfigResponse'),
        '400': errorResponse('`INVALID_WIFI_CONFIG_ID`, `INVALID_REQUEST` or `INVALID_CIDR`.'),
        ...standardErrors,
        '404': errorResponse('`WIFI_CONFIG_NOT_FOUND`.'),
        '409': errorResponse('`BSSID_ALREADY_CONFIGURED`.'),
      },
    },
    delete: {
      tags: ['Campus'],
      operationId: 'deleteWifiConfig',
      summary: 'Delete a campus Wi-Fi network',
      description:
        'Deletes the network and its links to halls. Attendance already recorded is unaffected. Audited as `WIFI_CONFIG_DELETE`.',
      ...adminAccess,
      parameters: [wifiIdParameter],
      responses: {
        '200': jsonResponse('Wi-Fi config deleted.', 'WifiConfigDeleteResponse'),
        '400': errorResponse('`INVALID_WIFI_CONFIG_ID`.'),
        ...standardErrors,
        '404': errorResponse('`WIFI_CONFIG_NOT_FOUND`.'),
      },
    },
  },
  '/lecture-halls': {
    get: {
      tags: ['Campus'],
      operationId: 'listLectureHalls',
      summary: 'List lecture halls',
      description:
        'LECTURER: active halls only, with `id`, `hall_name` and `geofence_radius_m`, for choosing a hall when opening a session. ADMIN and SUPER_ADMIN: every hall with its location and linked networks.',
      security: [{ bearerAuth: [] }],
      'x-required-access': 'STAFF',
      'x-implementation-status': 'implemented',
      responses: {
        '200': jsonResponse('Lecture halls, by name.', 'LectureHallList'),
        '401': errorResponse('A valid staff bearer token is required.'),
        '403': errorResponse('Student tokens are refused.'),
      },
    },
    post: {
      tags: ['Campus'],
      operationId: 'createLectureHall',
      summary: 'Add a lecture hall',
      description: 'Audited as `LECTURE_HALL_CREATE`.',
      ...adminAccess,
      requestBody: jsonBody('LectureHallCreateRequest'),
      responses: {
        '201': jsonResponse('Lecture hall created.', 'LectureHallResponse'),
        '400': errorResponse('`INVALID_REQUEST`.'),
        ...standardErrors,
        '409': errorResponse('`LECTURE_HALL_NAME_EXISTS`.'),
        '422': errorResponse('`WIFI_CONFIG_NOT_FOUND`: a listed network does not exist.'),
      },
    },
  },
  '/lecture-halls/{hall_id}': {
    get: {
      tags: ['Campus'],
      operationId: 'getLectureHall',
      summary: 'Get a lecture hall',
      ...adminAccess,
      parameters: [hallIdParameter],
      responses: {
        '200': jsonResponse('Lecture hall returned.', 'LectureHallResponse'),
        '400': errorResponse('`INVALID_HALL_ID`.'),
        ...standardErrors,
        '404': errorResponse('`LECTURE_HALL_NOT_FOUND`.'),
      },
    },
    patch: {
      tags: ['Campus'],
      operationId: 'updateLectureHall',
      summary: 'Update a lecture hall',
      description: 'Only new sessions use the new values. Audited as `LECTURE_HALL_UPDATE`.',
      ...adminAccess,
      parameters: [hallIdParameter],
      requestBody: jsonBody('LectureHallUpdateRequest'),
      responses: {
        '200': jsonResponse('Lecture hall updated.', 'LectureHallResponse'),
        '400': errorResponse('`INVALID_HALL_ID` or `INVALID_REQUEST`.'),
        ...standardErrors,
        '404': errorResponse('`LECTURE_HALL_NOT_FOUND`.'),
        '409': errorResponse('`LECTURE_HALL_NAME_EXISTS`.'),
      },
    },
    delete: {
      tags: ['Campus'],
      operationId: 'deleteLectureHall',
      summary: 'Delete a lecture hall',
      description:
        'Deletes the hall and its network links. A hall any session was opened in cannot be deleted; deactivate it instead. Audited as `LECTURE_HALL_DELETE`.',
      ...adminAccess,
      parameters: [hallIdParameter],
      responses: {
        '200': jsonResponse('Lecture hall deleted.', 'LectureHallDeleteResponse'),
        '400': errorResponse('`INVALID_HALL_ID`.'),
        ...standardErrors,
        '404': errorResponse('`LECTURE_HALL_NOT_FOUND`.'),
        '409': errorResponse('`LECTURE_HALL_HAS_SESSIONS`.'),
      },
    },
  },
  '/lecture-halls/{hall_id}/networks/{wifi_config_id}': {
    post: {
      tags: ['Campus'],
      operationId: 'linkHallNetwork',
      summary: 'Link a Wi-Fi network to a lecture hall',
      description:
        'A hall can be served by any number of networks, and a network can serve any number of halls. Repeating an existing link returns 200 and changes nothing. Audited as `LECTURE_HALL_NETWORK_LINK`.',
      ...adminAccess,
      parameters: [hallIdParameter, wifiIdParameter],
      responses: {
        '200': jsonResponse('Already linked.', 'HallNetworkLinkResponse'),
        '201': jsonResponse('Linked.', 'HallNetworkLinkResponse'),
        '400': errorResponse('`INVALID_HALL_ID` or `INVALID_WIFI_CONFIG_ID`.'),
        ...standardErrors,
        '404': errorResponse('`HALL_OR_WIFI_CONFIG_NOT_FOUND`.'),
      },
    },
    delete: {
      tags: ['Campus'],
      operationId: 'unlinkHallNetwork',
      summary: 'Unlink a Wi-Fi network from a lecture hall',
      description: 'Takes effect for the next check-in. Audited as `LECTURE_HALL_NETWORK_UNLINK`.',
      ...adminAccess,
      parameters: [hallIdParameter, wifiIdParameter],
      responses: {
        '200': jsonResponse('Unlinked.', 'HallNetworkLinkResponse'),
        '400': errorResponse('`INVALID_HALL_ID` or `INVALID_WIFI_CONFIG_ID`.'),
        ...standardErrors,
        '404': errorResponse('`LINK_NOT_FOUND`.'),
      },
    },
  },
};
