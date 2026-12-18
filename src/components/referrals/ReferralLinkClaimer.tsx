import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/store/useAuthStore';
import { useAppStore } from '@/store/useAppStore';
import { clearReferralLink, pendingReferralLink, referralsApi } from '@/lib/referrals';

/**
 * A doctor opened a referral link (app.vyasaa.com/r/CODE?referral=…) before
 * signing in or joining. As soon as they are signed in as a doctor, the referral
 * becomes theirs and opens — even while their registration is still being checked.
 */
export function ReferralLinkClaimer() {
  const user = useAuthStore(s => s.user);
  const approval = useAuthStore(s => s.approvalStatus);
  const navigate = useNavigate();
  const path = useLocation().pathname;
  const tried = useRef('');
  useEffect(() => {
    const token = pendingReferralLink();
    if (!token || !user || !['doctor', 'clinic_admin'].includes(user.role) || tried.current === `${user.id}|${token}`) return;
    tried.current = `${user.id}|${token}`;
    const toast = useAppStore.getState().showToast;
    referralsApi.claim(token).then(() => {
      clearReferralLink();
      if (approval === 'pending') { toast('The referral is saved for you — you will see it as soon as your registration is approved', 'success'); return; }
      toast('Referral received — accept it to see the patient', 'success');
      window.dispatchEvent(new Event('vyasa:referrals-changed'));
      navigate('/app/referrals?tab=received');
    }).catch(e => {
      clearReferralLink();
      toast(e instanceof Error ? e.message : 'Could not open the referral', 'error');
    });
  }, [user, approval, navigate, path]);
  return null;
}
