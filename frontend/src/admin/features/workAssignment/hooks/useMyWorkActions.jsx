import { useState } from 'react';
import { useToast } from '../../../../components/common/Toast';
import * as api from '../api/workAssignmentApi';
import CompleteMyWorkModal from '../components/CompleteMyWorkModal';
import MyWorkDetailsModal from '../components/MyWorkDetailsModal';

/**
 * What a user does with their own work: start it, mark pieces done, see its
 * details. Spread `cardProps(assignment)` on a MyWorkCard and render `dialogs`.
 *
 * @param {Object} options
 * @param {Object} [options.limits] - the API's limits
 * @param {Function} options.onChanged - reload after a change
 */
const useMyWorkActions = ({ limits, onChanged }) => {
  const toast = useToast();
  const [busyId, setBusyId] = useState(null);
  const [completing, setCompleting] = useState(null);
  const [detailsId, setDetailsId] = useState(null);

  const start = async (assignment) => {
    setBusyId(assignment._id);
    try {
      const result = await api.startMyWork(assignment._id);
      toast.success(result?.message || 'Started.');
      onChanged();
    } catch (err) {
      toast.error(err.message || 'Could not start.');
    } finally {
      setBusyId(null);
    }
  };

  const openDetails = (assignment) => setDetailsId(assignment._id);

  return {
    openDetails,
    cardProps: (assignment) => ({
      assignment,
      busy: busyId === assignment._id,
      onStart: start,
      onComplete: setCompleting,
      onDetails: openDetails,
    }),
    dialogs: (
      <>
        {completing && (
          <CompleteMyWorkModal
            assignment={completing}
            limits={limits}
            onClose={() => setCompleting(null)}
            onDone={(message) => {
              toast.success(message);
              setCompleting(null);
              setDetailsId(null);
              onChanged();
            }}
          />
        )}
        {detailsId && !completing && (
          <MyWorkDetailsModal
            assignmentId={detailsId}
            busy={busyId === detailsId}
            onClose={() => setDetailsId(null)}
            onStart={async (assignment) => {
              await start(assignment);
              setDetailsId(null);
            }}
            onComplete={setCompleting}
          />
        )}
      </>
    ),
  };
};

export default useMyWorkActions;
