export function canRetryInterruptedTask(
  category: string,
  allowedCategories?: readonly string[],
): boolean {
  return category === 'research' && allowedCategories?.includes('research') === true;
}
