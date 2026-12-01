// Every Redis key the app uses, in one place. Add new ones here.
const redisKeys = {
  companySettings: (vendorId) => `company-settings:${vendorId}`,
  companyMaster: (vendorId) => `company-master-configuration:${vendorId}`,
  websiteMaster: () => `website-master`,
  moduleMaster: () => `module-master`,
};

export default redisKeys;
