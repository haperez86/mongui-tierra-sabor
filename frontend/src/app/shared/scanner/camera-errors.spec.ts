import { cameraAvailable, classifyCameraError } from './camera-errors';

describe('camera errors', () => {
  it.each([
    [{ name: 'NotAllowedError' }, 'denied'],
    ['Permission denied', 'denied'],
    [{ name: 'NotFoundError' }, 'no-camera'],
    [{ name: 'NotReadableError' }, 'in-use'],
    [new Error('boom'), 'unknown'],
    [null, 'unknown'],
  ])('classifies %j as %s', (error, expected) => {
    expect(classifyCameraError(error)).toBe(expected);
  });

  it('flags an insecure context or a missing mediaDevices', () => {
    expect(cameraAvailable({ isSecureContext: false, mediaDevices: {} })).toBe('insecure');
    expect(cameraAvailable({ isSecureContext: true, mediaDevices: undefined })).toBe('insecure');
    expect(cameraAvailable({ isSecureContext: true, mediaDevices: {} })).toBeNull();
  });
});
