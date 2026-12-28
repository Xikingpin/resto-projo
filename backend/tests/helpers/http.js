import { request as httpRequest } from 'node:http';

export async function requestApp(app, path, options = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
  } = options;

  const requestHeaders = Object.fromEntries(
    Object.entries(headers).filter(([, value]) => value !== null && value !== undefined),
  );

  const hasExplicitOrigin = Object.keys(headers).some(
    (name) => name.toLowerCase() === 'origin',
  );

  if (!hasExplicitOrigin) {
    requestHeaders.origin = 'http://127.0.0.1:5173';
  }

  const server = app.listen(0, '127.0.0.1');

  try {
    await new Promise((resolve, reject) => {
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };

      const onError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };

      server.once('error', onError);
      server.once('listening', onListening);
    });

    const address = server.address();

    if (!address || typeof address === 'string') {
      throw new Error('The test HTTP server did not expose a TCP address.');
    }

    return await new Promise((resolve, reject) => {
      let settled = false;

      const fail = (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
      };

      const succeed = (value) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };

      const request = httpRequest(
        {
          hostname: '127.0.0.1',
          port: address.port,
          path,
          method,
          headers: requestHeaders,
          agent: false,
        },
        (response) => {
          const chunks = [];

          response.on('data', (chunk) => {
            chunks.push(chunk);
          });

          response.once('error', fail);
          response.once('aborted', () => {
            fail(new Error('The test HTTP response was aborted.'));
          });

          response.once('end', () => {
            const responseBody = Buffer.concat(chunks).toString('utf8');
            const responseHeaders = response.headers;

            succeed({
              status: response.statusCode,
              headers: {
                get(name) {
                  const value = responseHeaders[String(name).toLowerCase()];

                  if (value === undefined) {
                    return null;
                  }

                  return Array.isArray(value)
                    ? value.join(', ')
                    : String(value);
                },
              },
              text: async () => responseBody,
            });
          });
        },
      );

      request.once('error', fail);

      if (body === undefined) {
        request.end();
      } else {
        request.end(body);
      }
    });
  } finally {
    if (server.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }
  }
}
