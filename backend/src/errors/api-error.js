const API_ERROR_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,63}$/;

export class ApiError extends Error {
  constructor(status, code, message, options = {}) {
    if (
      !Number.isInteger(status) ||
      status < 400 ||
      status > 599
    ) {
      throw new TypeError('ApiError status must be an HTTP error status from 400 to 599.');
    }

    if (
      typeof code !== 'string' ||
      !API_ERROR_CODE_PATTERN.test(code)
    ) {
      throw new TypeError('ApiError code must be a valid uppercase API error code.');
    }

    if (
      typeof message !== 'string' ||
      message.trim() === ''
    ) {
      throw new TypeError('ApiError message must be a non-empty public message.');
    }

    super(message, options.cause === undefined
      ? undefined
      : { cause: options.cause });

    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.publicMessage = message;
    this.isOperational = true;
  }
}
