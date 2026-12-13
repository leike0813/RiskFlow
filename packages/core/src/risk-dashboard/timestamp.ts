/** 六位小数 UTC 时间文本：字符串序与时间序一致，可直接用于游标比较。 */
export const dashboardTimestampV1 = (value: Date): string => {
  const iso = value.toISOString();
  return `${iso.slice(0, 19)}.${iso.slice(20, 23)}000Z`;
};
