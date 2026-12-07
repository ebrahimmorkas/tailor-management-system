import Card from '../../../../components/common/Card/Card';
import BillNumberSettingsCard from '../components/BillNumberSettingsCard';
import ModuleDisplayNamesCard from '../components/ModuleDisplayNamesCard';
import FabricRollSizesCard from '../components/FabricRollSizesCard';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';

/**
 * Company Settings: the vendor's own configuration - Bill Number, Display
 * names (shown only when the vendor has a module that has one) and Fabric
 * roll sizes (shown only while Fabric Master is on) so far; the
 * remaining sections (company details, contacts, policies, ...) will be added
 * here as their own cards. A user without the Edit permission sees them
 * read-only.
 */
const CompanySettingsPage = () => {
  const access = useModuleAccess('COMPANY_SETTINGS');

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Company Settings</h1>
        <p className="text-sm text-gray-500">How your store works.</p>
      </div>

      <Card
        title="Bill Number"
        subtitle="How bill numbers are formed for your customers."
        variant="outlined"
      >
        <BillNumberSettingsCard readOnly={!access.can('edit')} />
      </Card>

      <ModuleDisplayNamesCard readOnly={!access.can('edit')} />

      <FabricRollSizesCard readOnly={!access.can('edit')} />
    </div>
  );
};

export default CompanySettingsPage;
