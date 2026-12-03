require('dotenv').config();

const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const app = express();

const PORT =
  Number(process.env.PORT) || 3001;

const FRONTEND_URL =
  process.env.FRONTEND_URL ||
  'http://localhost:4200';

const ACCESS_TOKEN_SECRET =
  process.env.ACCESS_TOKEN_SECRET;

const REFRESH_TOKEN_SECRET =
  process.env.REFRESH_TOKEN_SECRET;

const JSON_SERVER_URL =
  process.env.JSON_SERVER_URL ||
  'http://localhost:3000';


/*
 * Stop startup if JWT secrets are missing.
 */
if (
  !ACCESS_TOKEN_SECRET ||
  !REFRESH_TOKEN_SECRET
) {
  throw new Error(
    'JWT secrets are missing from backend/.env'
  );
}


/*
 * Allow Angular to call this backend.
 */
app.use(
  cors({
    origin: FRONTEND_URL,
    credentials: true
  })
);

app.use(express.json());

app.use(cookieParser());


/*
 * Temporary users for learning.
 *
 * Later these could come from SQL Server.
 */
const users = [
  {
    id: 1,
    name: 'EMS Administrator',
    email: 'admin@ems.com',

    passwordHash: bcrypt.hashSync(
      'Admin@123',
      10
    ),

    role: 'Admin'
  },

  {
    id: 2,
    name: 'EMS User',
    email: 'user@ems.com',

    passwordHash: bcrypt.hashSync(
      'User@123',
      10
    ),

    role: 'User'
  }
];


/*
 * Active refresh sessions.
 *
 * This Map is fine for learning.
 *
 * It will be cleared whenever the
 * backend server restarts.
 */
const refreshSessions =
  new Map();


/*
 * Convert our internal user object into
 * a safe object that can be returned
 * to Angular.
 */
function createSafeUser(user) {

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role
  };

}


/*
 * CREATE ACCESS TOKEN
 *
 * Short-lived JWT used for API requests.
 */
function createAccessToken(user) {

  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      role: user.role,
      type: 'access'
    },

    ACCESS_TOKEN_SECRET,

    {
      expiresIn: '15m'
    }
  );

}


/*
 * CREATE REFRESH TOKEN
 *
 * Longer-lived token used only for
 * obtaining new access tokens.
 */
function createRefreshToken(user) {

  const tokenId =
    crypto.randomUUID();


  const refreshToken =
    jwt.sign(
      {
        sub: String(user.id),

        type: 'refresh',

        jti: tokenId
      },

      REFRESH_TOKEN_SECRET,

      {
        expiresIn: '7d'
      }
    );


  /*
   * Remember this refresh session.
   */
  refreshSessions.set(
    tokenId,
    user.id
  );


  return refreshToken;

}


/*
 * Store refresh token inside an
 * HttpOnly cookie.
 */
function setRefreshCookie(
  response,
  refreshToken
) {

  response.cookie(
    'ems_refresh_token',

    refreshToken,

    {
      /*
       * Angular JavaScript cannot directly
       * read the refresh token.
       */
      httpOnly: true,


      /*
       * false only because localhost is HTTP.
       *
       * Production HTTPS:
       * secure: true
       */
      secure: false,


      /*
       * Adds protection against CSRF.
       */
      sameSite: 'lax',


      /*
       * Only authentication routes need
       * this cookie.
       */
      path: '/api/auth',


      /*
       * 7 days
       */
      maxAge:
        7 * 24 * 60 * 60 * 1000
    }
  );

}


/*
 * Remove refresh cookie.
 */
function clearRefreshCookie(
  response
) {

  response.clearCookie(
    'ems_refresh_token',

    {
      httpOnly: true,

      secure: false,

      sameSite: 'lax',

      path: '/api/auth'
    }
  );

}


/*
 * =====================================================
 * LOGIN
 * =====================================================
 *
 * POST /api/auth/login
 */
app.post(
  '/api/auth/login',

  async (
    request,
    response
  ) => {

    const {
      email,
      password
    } = request.body;


    if (
      !email ||
      !password
    ) {

      return response
        .status(400)
        .json({

          message:
            'Email and password are required.'

        });

    }


    const user =
      users.find(

        item =>
          item.email.toLowerCase() ===
          String(email).toLowerCase()

      );


    if (!user) {

      return response
        .status(401)
        .json({

          message:
            'Invalid email or password.'

        });

    }


    const passwordMatches =
      await bcrypt.compare(

        password,

        user.passwordHash

      );


    if (!passwordMatches) {

      return response
        .status(401)
        .json({

          message:
            'Invalid email or password.'

        });

    }


    /*
     * Password correct.
     *
     * Create both tokens.
     */
    const accessToken =
      createAccessToken(user);


    const refreshToken =
      createRefreshToken(user);


    /*
     * Refresh token goes into secure
     * browser-managed cookie.
     */
    setRefreshCookie(
      response,
      refreshToken
    );


    /*
     * Angular receives ONLY:
     *
     * access token + normal user info.
     */
    return response
      .status(200)
      .json({

        accessToken,

        user:
          createSafeUser(user)

      });

  }
);


/*
 * =====================================================
 * REFRESH
 * =====================================================
 *
 * POST /api/auth/refresh
 */
app.post(
  '/api/auth/refresh',

  (
    request,
    response
  ) => {

    const oldRefreshToken =
      request.cookies
        .ems_refresh_token;


    if (!oldRefreshToken) {

      return response
        .status(401)
        .json({

          message:
            'Refresh token is missing.'

        });

    }


    try {

      /*
       * Validate refresh JWT.
       */
      const payload =
        jwt.verify(

          oldRefreshToken,

          REFRESH_TOKEN_SECRET

        );


      if (
        payload.type !== 'refresh' ||
        !payload.jti
      ) {

        throw new Error(
          'Invalid refresh token'
        );

      }


      /*
       * Make sure this refresh session
       * still exists on the server.
       */
      const storedUserId =
        refreshSessions.get(
          payload.jti
        );


      if (!storedUserId) {

        throw new Error(
          'Refresh session is invalid'
        );

      }


      const user =
        users.find(

          item =>
            item.id ===
            storedUserId

        );


      if (!user) {

        throw new Error(
          'User does not exist'
        );

      }


      /*
       * REFRESH TOKEN ROTATION
       *
       * Kill old refresh token.
       */
      refreshSessions.delete(
        payload.jti
      );


      /*
       * Generate a completely new
       * refresh token.
       */
      const newRefreshToken =
        createRefreshToken(user);


      /*
       * Generate new access JWT.
       */
      const newAccessToken =
        createAccessToken(user);


      /*
       * Replace old refresh cookie.
       */
      setRefreshCookie(

        response,

        newRefreshToken

      );


      /*
       * Give Angular the new access token.
       */
      return response
        .status(200)
        .json({

          accessToken:
            newAccessToken,

          user:
            createSafeUser(user)

        });

    }

    catch (error) {

      /*
       * Refresh token invalid/expired.
       *
       * Remove its cookie.
       */
      clearRefreshCookie(
        response
      );


      return response
        .status(401)
        .json({

          message:
            'Refresh token is invalid or expired.'

        });

    }

  }
);


/*
 * =====================================================
 * LOGOUT
 * =====================================================
 *
 * POST /api/auth/logout
 */
app.post(
  '/api/auth/logout',

  (
    request,
    response
  ) => {

    const refreshToken =
      request.cookies
        .ems_refresh_token;


    if (refreshToken) {

      try {

        const payload =
          jwt.verify(

            refreshToken,

            REFRESH_TOKEN_SECRET

          );


        if (payload.jti) {

          /*
           * Kill the server-side refresh session.
           */
          refreshSessions.delete(
            payload.jti
          );

        }

      }

      catch {

        /*
         * Ignore.
         *
         * We still want to clear the cookie.
         */
      }

    }


    clearRefreshCookie(
      response
    );


    return response
      .status(204)
      .send();

  }
);


/*
 * =====================================================
 * PROTECTED TEST ENDPOINT
 * =====================================================
 *
 * GET /api/auth/profile
 */
app.get(
  '/api/auth/profile',

  authenticateAccessToken,

  (
    request,
    response
  ) => {

    const userId =
      Number(
        request.user.sub
      );


    const user =
      users.find(

        item =>
          item.id === userId

      );


    if (!user) {

      return response
        .status(404)
        .json({

          message:
            'User not found.'

        });

    }


    return response
      .status(200)
      .json(

        createSafeUser(user)

      );

  }
);


/*
 * =====================================================
 * JWT VALIDATION MIDDLEWARE
 * =====================================================
 */
function authenticateAccessToken(
  request,
  response,
  next
) {

  const authorizationHeader =
    request.headers
      .authorization;


  if (!authorizationHeader) {

    return response
      .status(401)
      .json({

        message:
          'Authorization header is missing.'

      });

  }


  const [
    authorizationType,
    accessToken
  ] =
    authorizationHeader
      .split(' ');


  if (
    authorizationType !==
      'Bearer' ||

    !accessToken
  ) {

    return response
      .status(401)
      .json({

        message:
          'Authorization header is invalid.'

      });

  }


  try {

    const payload =
      jwt.verify(

        accessToken,

        ACCESS_TOKEN_SECRET

      );


    if (
      payload.type !==
      'access'
    ) {

      throw new Error(
        'Invalid token type'
      );

    }


    request.user =
      payload;


    next();

  }

  catch {

    return response
      .status(401)
      .json({

        message:
          'Access token is invalid or expired.'

      });

  }

}

function requireAdmin(
  request,
  response,
  next
) {

  /*
   * authenticateAccessToken() already
   * placed the JWT payload here:
   *
   * request.user
   */

  if (
    request.user.role !== 'Admin'
  ) {

    return response
      .status(403)
      .json({
        message:
          'Admin permission is required.'
      });

  }

  next();
}


/*
 * =====================================================
 * HEALTH CHECK
 * =====================================================
 *
 * GET /api/health
 */
app.get(
  '/api/health',

  (
    request,
    response
  ) => {

    return response
      .status(200)
      .json({

        message:
          'EMS authentication backend is running.'

      });

  }
);


/*
 * =====================================================
 * START SERVER
 * =====================================================
 */
app.listen(
  PORT,

  () => {

    console.log(

      `EMS authentication backend running at http://localhost:${PORT}`

    );

  }
);

app.delete(
  '/api/auth/admin-test',

  authenticateAccessToken,

  requireAdmin,

  (request, response) => {

    return response
      .status(200)
      .json({
        message:
          'Admin authorization successful.'
      });

  }
);

async function forwardJsonResponse(
  upstreamResponse,
  response
) {

  const responseText =
    await upstreamResponse.text();

  if (!responseText) {

    return response
      .status(upstreamResponse.status)
      .send();

  }

  try {

    const responseBody =
      JSON.parse(responseText);

    return response
      .status(upstreamResponse.status)
      .json(responseBody);

  } catch {

    return response
      .status(upstreamResponse.status)
      .send(responseText);

  }
}

function validateEmployee(employee) {

  const requiredFields = [
    'employeeCode',
    'name',
    'email',
    'phone',
    'departmentId',
    'designation',
    'salary',
    'joiningDate',
    'active'
  ];


  const missingFields =
    requiredFields.filter(
      field =>
        employee[field] === undefined ||
        employee[field] === null ||
        employee[field] === ''
    );


  if (missingFields.length > 0) {

    return {
      valid: false,

      message:
        `Missing fields: ${missingFields.join(', ')}`
    };
  }


  if (
    typeof employee.salary !== 'number' ||
    employee.salary < 0
  ) {

    return {
      valid: false,

      message:
        'Salary must be a non-negative number.'
    };
  }


  if (
    typeof employee.active !== 'boolean'
  ) {

    return {
      valid: false,

      message:
        'Active must be a boolean value.'
    };
  }


  return {
    valid: true
  };
}

app.get(
  '/api/employees',

  authenticateAccessToken,

  async (
    request,
    response
  ) => {

    try {

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/employees`
        );


      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to load employees:',
        error
      );


      return response
        .status(502)
        .json({
          message:
            'Employee data service is unavailable.'
        });

    }
  }
);

app.get(
  '/api/employees/:id',

  authenticateAccessToken,

  async (
    request,
    response
  ) => {

    try {

      const employeeId =
        encodeURIComponent(
          request.params.id
        );


      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/employees/${employeeId}`
        );


      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to load employee:',
        error
      );


      return response
        .status(502)
        .json({
          message:
            'Employee data service is unavailable.'
        });

    }
  }
);

app.post(
  '/api/employees',

  authenticateAccessToken,

  requireAdmin,

  async (
    request,
    response
  ) => {

    const validation =
      validateEmployee(request.body);


    if (!validation.valid) {

      return response
        .status(400)
        .json({
          message:
            validation.message
        });

    }


    try {

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/employees`,
          {
            method: 'POST',

            headers: {
              'Content-Type':
                'application/json'
            },

            body: JSON.stringify(
              request.body
            )
          }
        );


      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to add employee:',
        error
      );


      return response
        .status(502)
        .json({
          message:
            'Employee data service is unavailable.'
        });

    }
  }
);

app.put(
  '/api/employees/:id',

  authenticateAccessToken,

  requireAdmin,

  async (
    request,
    response
  ) => {

    const validation =
      validateEmployee(request.body);


    if (!validation.valid) {

      return response
        .status(400)
        .json({
          message:
            validation.message
        });

    }


    try {

      const employeeId =
        encodeURIComponent(
          request.params.id
        );


      const employee = {
        ...request.body,

        id: request.params.id
      };


      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/employees/${employeeId}`,
          {
            method: 'PUT',

            headers: {
              'Content-Type':
                'application/json'
            },

            body: JSON.stringify(
              employee
            )
          }
        );


      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to update employee:',
        error
      );


      return response
        .status(502)
        .json({
          message:
            'Employee data service is unavailable.'
        });

    }
  }
);

app.delete(
  '/api/employees/:id',

  authenticateAccessToken,

  requireAdmin,

  async (
    request,
    response
  ) => {

    try {

      const employeeId =
        encodeURIComponent(
          request.params.id
        );


      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/employees/${employeeId}`,
          {
            method: 'DELETE'
          }
        );


      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to delete employee:',
        error
      );


      return response
        .status(502)
        .json({
          message:
            'Employee data service is unavailable.'
        });

    }
  }
);

app.get(
  '/api/departments',

  authenticateAccessToken,

  async (request, response) => {

    try {

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/departments`
        );

      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to load departments:',
        error
      );

      return response
        .status(502)
        .json({
          message:
            'Department data service is unavailable.'
        });
    }
  }
);

app.get(
  '/api/departments/:id',

  authenticateAccessToken,

  async (request, response) => {

    try {

      const departmentId =
        encodeURIComponent(
          request.params.id
        );

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/departments/${departmentId}`
        );

      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to load department:',
        error
      );

      return response
        .status(502)
        .json({
          message:
            'Department data service is unavailable.'
        });
    }
  }
);

app.post(
  '/api/departments',

  authenticateAccessToken,

  requireAdmin,

  async (request, response) => {

    try {

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/departments`,
          {
            method: 'POST',

            headers: {
              'Content-Type':
                'application/json'
            },

            body: JSON.stringify(
              request.body
            )
          }
        );

      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to add department:',
        error
      );

      return response
        .status(502)
        .json({
          message:
            'Department data service is unavailable.'
        });
    }
  }
);

app.put(
  '/api/departments/:id',

  authenticateAccessToken,

  requireAdmin,

  async (request, response) => {

    try {

      const departmentId =
        encodeURIComponent(
          request.params.id
        );

      const department = {
        ...request.body,
        id: request.params.id
      };

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/departments/${departmentId}`,
          {
            method: 'PUT',

            headers: {
              'Content-Type':
                'application/json'
            },

            body: JSON.stringify(
              department
            )
          }
        );

      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to update department:',
        error
      );

      return response
        .status(502)
        .json({
          message:
            'Department data service is unavailable.'
        });
    }
  }
);

app.delete(
  '/api/departments/:id',

  authenticateAccessToken,

  requireAdmin,

  async (request, response) => {

    try {

      const departmentId =
        encodeURIComponent(
          request.params.id
        );

      const upstreamResponse =
        await fetch(
          `${JSON_SERVER_URL}/departments/${departmentId}`,
          {
            method: 'DELETE'
          }
        );

      return forwardJsonResponse(
        upstreamResponse,
        response
      );

    } catch (error) {

      console.error(
        'Failed to delete department:',
        error
      );

      return response
        .status(502)
        .json({
          message:
            'Department data service is unavailable.'
        });
    }
  }
);