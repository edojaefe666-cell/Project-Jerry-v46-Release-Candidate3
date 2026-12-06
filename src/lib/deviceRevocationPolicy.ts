export type ActiveDeviceForRevocation = { id: string; deviceId: string };
export type DeviceRevocationDecision =
  | 'eligible'
  | 'last_active_device'
  | 'target_not_active'
  | 'requester_not_active'
  | 'self_revocation';

/** Pure guard shared by the transactional store and focused policy tests. */
export function assessDeviceRevocation(
  activeDevices: readonly ActiveDeviceForRevocation[],
  targetRegistrationId: string,
  requestingDeviceId: string,
): DeviceRevocationDecision {
  if (activeDevices.length <= 1) return 'last_active_device';
  const requester = activeDevices.find((device) => device.deviceId === requestingDeviceId);
  if (!requester) return 'requester_not_active';
  const target = activeDevices.find((device) => device.id === targetRegistrationId);
  if (!target) return 'target_not_active';
  if (target.deviceId === requestingDeviceId) return 'self_revocation';
  return 'eligible';
}
