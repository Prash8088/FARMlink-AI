/**
 * Standardized API Response Helpers
 */

const successResponse = (res, arg2, arg3 = null, statusCode = 200) => {
  let message = 'Operation successful';
  let data = null;

  if (typeof arg2 === 'string') {
    message = arg2;
    data = arg3;
  } else {
    data = arg2;
    if (typeof arg3 === 'string') {
      message = arg3;
    } else if (typeof arg3 === 'number') {
      statusCode = arg3;
    }
  }

  const response = {
    success: true,
    message,
    ...(data !== null && { data })
  };
  return res.status(statusCode).json(response);
};

const errorResponse = (res, message, statusCode = 400, errors = null) => {
  const response = {
    success: false,
    message,
    ...(errors !== null && { errors })
  };
  return res.status(statusCode).json(response);
};

module.exports = {
  successResponse,
  errorResponse
};
