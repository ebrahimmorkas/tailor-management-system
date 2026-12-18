import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../../../components/common/Buttons/Button';
import StatCard from '../../../../components/common/StatCard/StatCard';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import SegmentedControl from '../../../../components/common/SegmentedControl/SegmentedControl';
import { useToast } from '../../../../components/common/Toast';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { useAuth } from '../../login/hooks/useAuth';
import * as api from '../api/workAssignmentApi';
import useAssignmentActions from '../hooks/useAssignmentActions';
import MyDashboard from '../components/MyDashboard';
import StepBoardModal from '../components/StepBoardModal';
import MoveOnModal from '../components/MoveOnModal';
import { isOutHouse } from '../constants/workAssignment';

const ADMIN = '/admin';

// Picks the tone of a step card from what is waiting.
const stepTone = (step) => {
  if (step.tentative > 0) return 'amber';
  return step.done > 0 ? 'blue' : 'gray';
};

const stepHint = (step) => {
  if (step.done + step.tentative === 0) return 'nothing waiting';
  if (step.tentative > 0) return `${step.done} back · ${step.tentative} due back`;
  return 'pieces waiting for the next step';
};

// The shop's work at a glance - for users who can see Work Assignment:
// orders ready to deliver, and per work the pieces done and waiting for the
// next step ("tentatively" for Out House work due back but not confirmed).
const WorkDashboard = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const access = useModuleAccess('WORK_ASSIGNMENT');
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  // The card opened (work id), and whether its list is hidden behind a dialog.
  const [openStepId, setOpenStepId] = useState('');
  const [boardHidden, setBoardHidden] = useState(false);
  const [moving, setMoving] = useState(null);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  const work = useAssignmentActions({
    can: access.can,
    today: state.data?.today,
    limits: state.data?.limits || {},
    onChanged: reload,
    onMessage: toast.success,
    onClose: () => setBoardHidden(false),
  });

  useEffect(() => {
    const controller = new AbortController();
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading' }));
    api.getDashboard(controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setState({ status: 'error', data: null, error: err.message || 'Could not load the dashboard.' });
      });
    return () => controller.abort();
  }, [reloadKey]);

  if (state.status === 'loading') return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (state.status === 'error') {
    return <EmptyState title="Could not load the dashboard" description={state.error} action={<Button onClick={reload}>Try again</Button>} />;
  }

  const { data } = state;
  const openOrderWork = (orderId) => navigate(`${ADMIN}/orders/${encodeURIComponent(orderId)}/work`);
  const openStep = data.steps.find((s) => s.work._id === openStepId) || null;

  return (
    <div className="space-y-5">
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={reload} loading={state.status === 'refreshing'}>Refresh</Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Ready to deliver"
          value={data.cards.readyOrders}
          hint="orders ready for the customer"
          tone={data.cards.readyOrders ? 'green' : 'gray'}
          onClick={() => navigate(`${ADMIN}/orders?workStage=READY`)}
        />
        {data.steps.map((step) => (
          <StatCard
            key={step.work._id}
            label={`${step.work.name} done${isOutHouse(step.work) ? ' (tentatively)' : ''}`}
            value={step.done + step.tentative}
            hint={stepHint(step)}
            tone={stepTone(step)}
            onClick={() => setOpenStepId(step.work._id)}
          />
        ))}
      </div>

      {data.steps.length === 0 && (
        <p className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Add a flow in Flow Master (e.g. Cutting → Embroidery → Stitching) to see the pieces done at each step here.
        </p>
      )}

      {openStep && !boardHidden && (
        <StepBoardModal
          step={openStep}
          canMove={access.can('create')}
          canConfirm={access.can('edit')}
          onMove={(row) => {
            setBoardHidden(true);
            setMoving({ row, fromWorkId: openStep.work._id });
          }}
          onConfirm={(assignment) => {
            setBoardHidden(true);
            work.openAction('receive', assignment);
          }}
          onOpenOrder={openOrderWork}
          onClose={() => setOpenStepId('')}
        />
      )}
      {moving && (
        <MoveOnModal
          row={moving.row}
          fromWorkId={moving.fromWorkId}
          canChangeFlow={access.can('edit')}
          onClose={() => {
            setMoving(null);
            setBoardHidden(false);
          }}
          onMoved={(message) => {
            toast.success(message);
            setMoving(null);
            setBoardHidden(false);
            reload();
          }}
        />
      )}
      {work.dialogs}
    </div>
  );
};

const VIEWS = [
  { value: 'shop', label: 'Shop' },
  { value: 'mine', label: 'My work' },
];

/**
 * Dashboard (/admin/dashboard), open to every signed-in user: their own work
 * (My Work), and for users who can see Work Assignment also the shop's.
 */
const DashboardPage = () => {
  const { user } = useAuth();
  const canSeeShop = useModuleAccess('WORK_ASSIGNMENT').can('view');
  const canSeeMine = useModuleAccess('MY_WORK').isAvailable;
  const [view, setView] = useState('shop');
  const showShop = canSeeShop && (view === 'shop' || !canSeeMine);
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Dashboard</h1>
          {user?.name && <p className="text-sm text-gray-500">Welcome, {user.name}.</p>}
        </div>
        {canSeeShop && canSeeMine && <SegmentedControl ariaLabel="Show" size="md" options={VIEWS} value={view} onChange={setView} />}
      </div>
      {showShop && <WorkDashboard />}
      {!showShop && canSeeMine && <MyDashboard />}
      {!showShop && !canSeeMine && (
        <EmptyState title="Nothing to show yet" description="Your work will show here once the shop starts giving work in the system." />
      )}
    </div>
  );
};

export default DashboardPage;
