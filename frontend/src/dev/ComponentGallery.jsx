import { lazy, Suspense, useMemo } from 'react';
import Sidebar from '../components/ui/Sidebar';
import Spinner from '../components/common/Spinner';
import { useSessionStorageState } from '../hooks/useSessionStorageState';

// Every component's interactive demo page (components/common/<Name>/<Name>_test.jsx),
// found automatically - a new component with a *_test.jsx file shows up here
// with no extra wiring. Loaded lazily, and this page only exists in
// development (see main.jsx), so the demos never reach the production bundle.
const demoModules = import.meta.glob('../components/common/*/*_{test,Test}.jsx');

const demos = Object.entries(demoModules)
  .map(([path, load]) => {
    const name = path.split('/').at(-2);
    return { key: name, label: name, Component: lazy(load) };
  })
  .sort((a, b) => a.label.localeCompare(b.label));

/** Open /dev/components while `npm run dev` is running. */
const ComponentGallery = () => {
  const [activeKey, setActiveKey] = useSessionStorageState('tms.dev.activeComponent', demos[0]?.key);
  const active = useMemo(() => demos.find((d) => d.key === activeKey) || demos[0], [activeKey]);
  const ActiveDemo = active?.Component;

  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar
        brand="Components"
        subtitle={`${demos.length} reusable components`}
        items={demos.map(({ key, label }) => ({ key, label }))}
        activeKey={active?.key}
        onNavigate={setActiveKey}
      />
      <main className="flex-1 overflow-y-auto">
        <Suspense fallback={<div className="flex justify-center py-20"><Spinner size="lg" /></div>}>
          {ActiveDemo && <ActiveDemo />}
        </Suspense>
      </main>
    </div>
  );
};

export default ComponentGallery;
