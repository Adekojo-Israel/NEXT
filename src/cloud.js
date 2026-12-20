/* NEXT v0.8 cloud data layer. Uses only the dedicated NEXT Supabase project. */
(() => {
  const client = window.NEXT_SUPABASE_CLIENT;
  const statusEl = document.querySelector('.demo-pill');
  const statusLabels = {
    submitted: 'Submitted', under_review: 'Under review', acknowledged: 'Acknowledged',
    in_progress: 'In progress', resolved: 'Resolved', rejected: 'Rejected'
  };
  // v16.1.0 (Part 3): generic 8-character references replace the old date-based format.
  // Alphabet excludes ambiguous characters (I, L, O, 0, 1). crypto.getRandomValues is used;
  // rejection sampling (bytes >= 248 redrawn) so % 31 over the 31-symbol alphabet is exactly uniform. A reference is an identifier only,
  // never an authorisation mechanism. Legacy NX-…/CV-…/IN-…/PJ-…/HR-… codes stay valid.
  const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const ref = () => { const b = new Uint8Array(8); for (let i = 0; i < 8; i++) { let x; do { x = crypto.getRandomValues(new Uint8Array(1))[0]; } while (x >= 248); b[i] = x; } let s = ''; for (let i = 0; i < 8; i++) s += REF_ALPHABET[b[i] % 31]; return s; };

  async function currentUser() {
    if (!client) return null;
    // Wait for the initial session restoration exactly once before asking
    // Supabase for the user, so a freshly loaded page never mistakes a
    // not-yet-restored session for "signed out". The promise resolves once
    // (see auth.js), so this adds no repeated auth checks and no timers.
    if (window.NEXT_AUTH_SESSION_READY) {
      try { await window.NEXT_AUTH_SESSION_READY; } catch { /* fall through to getUser */ }
    }
    // After the first restoration, auth.js keeps window.NEXT_CURRENT_USER fresh
    // (onAuthStateChange / refreshSession), so repeated checks are local and do
    // not cost a network round trip (rev F). getUser() is only the fallback.
    if (window.NEXT_CURRENT_USER !== undefined) return window.NEXT_CURRENT_USER || null;
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    return data.user || null;
  }

  async function listReports() {
    if (!client) return null;
    const user = await currentUser();
    if (!user) return [];
    const { data, error } = await client
      .from('community_reports')
      .select('*,report_evidence(*)')
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;

    return Promise.all((data || []).map(async report => {
      const evidence = [];
      for (const item of (report.report_evidence || [])) {
        // Evidence policies intentionally restrict metadata and signed URLs to owners/admins.
        const { data: signed, error: signError } = await client.storage
          .from('next-report-evidence').createSignedUrl(item.storage_path, 300);
        if (!signError && signed?.signedUrl) evidence.push(signed.signedUrl);
      }
      return {
        id: report.reference_code,
        name: report.title,
        kind: report.category,
        description: report.description,
        state: report.state,
        lga: report.lga,
        area: report.community,
        landmark: report.landmark || '',
        privacy: report.location_privacy,
        coords: report.latitude != null ? `${report.latitude}, ${report.longitude}` : '',
        date: new Date(report.created_at).toLocaleString('en-NG'),
        status: statusLabels[report.status] || report.status || 'Submitted',
        evidence,
        caption: (report.report_evidence || []).map(x => x.caption).filter(Boolean).join('; '),
        evidenceCaptions: (report.report_evidence || []).map(x => x.caption || ''),
        cloudId: report.id,
        verification: report.verification_status,
        source: 'cloud'
      };
    }));
  }

  async function submitReport(item, files, onProgress) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser();
    if (!user) throw new Error('Sign in to your NEXT account before submitting a cloud report.');
    const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    for (const file of files || []) {
      if (!acceptedTypes.includes(file.type)) throw new Error('Evidence must be JPG, PNG or WebP.');
      if (file.size > 5 * 1024 * 1024) throw new Error('Each evidence image must be 5 MB or smaller.');
    }
    const coords = (item.coords || '').split(',').map(x => x.trim());
    const row = {
      reference_code: null, owner_id: user.id, title: item.name,
      category: item.kind, description: item.description, state: item.state,
      lga: item.lga, community: item.area, landmark: item.landmark || null,
      location_privacy: item.privacy,
      latitude: coords.length === 2 && coords[0] !== '' ? Number(coords[0]) : null,
      longitude: coords.length === 2 && coords[1] !== '' ? Number(coords[1]) : null
    };
    // v16.1.0: collision-safe reference allocation — on a unique violation (23505)
    // a fresh cryptographically random reference is generated and the insert retried.
    let created = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      row.reference_code = ref();
      const { data: c, error } = await client.from('community_reports').insert(row).select().single();
      if (!error) created = c;
      else if (error.code !== '23505') throw error;
    }
    if (!created) throw new Error('Could not allocate a unique report reference — please try again.');

    const uploaded = [];
    try {
      for (const file of files || []) {
        const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[file.type];
        const path = `${user.id}/${created.id}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await client.storage.from('next-report-evidence')
          .upload(path, file, { contentType: file.type, upsert: false,
            onUploadProgress: (evt) => { if (typeof onProgress === 'function') { const pct = evt && evt.total ? Math.round((evt.loaded / evt.total) * 100) : null; try { onProgress(uploaded.length, pct, (files || []).length); } catch {} } } });
        if (uploadError) throw uploadError;
        uploaded.push(path);
        const { error: metadataError } = await client.from('report_evidence').insert({
          report_id: created.id, owner_id: user.id, storage_path: path,
          media_type: file.type, caption: item.caption || null
        });
        if (metadataError) throw metadataError;
      }
    } catch (error) {
      if (uploaded.length) await client.storage.from('next-report-evidence').remove(uploaded);
      await client.from('community_reports').delete().eq('id', created.id);
      throw error;
    }

    // Reload the row through the same RLS-protected path used by the register.
    const rows = await listReports();
    return rows.find(report => report.cloudId === created.id) || {
      ...item, id: created.reference_code, cloudId: created.id,
      date: new Date(created.created_at).toLocaleString('en-NG'),
      status: 'Submitted', evidence: [], source: 'cloud'
    };
  }

  async function refreshProfile() {
    if (!client) return null;
    const user = await currentUser();
    if (!user) return null;
    const { data, error } = await client.from('profiles')
      .select('full_name,role,requested_role,role_status').eq('id', user.id).single();
    if (error) throw error;
    return data;
  }

  async function saveProfile(fullName) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser();
    if (!user) throw new Error('Sign in to your NEXT account first.');
    const cleanName = String(fullName || '').trim();
    if (cleanName.length < 2 || cleanName.length > 100) throw new Error('Full name must be between 2 and 100 characters.');
    const { data, error } = await client.from('profiles')
      .update({ full_name: cleanName }).eq('id', user.id)
      .select('full_name,role,requested_role,role_status').single();
    if (error) throw error;
    return data;
  }

  async function submitCommunityFeedback(referenceCode, signal, comment='') {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in before submitting feedback.');
    if (!['Still happening','Improving','Resolved','Worsened'].includes(signal)) throw new Error('Choose a valid feedback status.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('community_feedback').insert({report_id:report.id,owner_id:user.id,signal,comment:String(comment).trim().slice(0,400)}).select().single();
    if (error) throw error; return data;
  }

  async function listPublicUpdates(referenceCode) {
    if (!client) return [];
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('public_incident_updates').select('id,update_type,message,created_at').eq('report_id',report.id).order('created_at',{ascending:false});
    if (error) throw error; return data || [];
  }

  async function recordModeration(referenceCode, decision, reviewerNote='', publicApproved=false) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    if (!['Pending','Approved','Changes requested','Rejected'].includes(decision)) throw new Error('Choose a valid moderation decision.');
    if (String(reviewerNote).length > 1000) throw new Error('Reviewer note must be 1,000 characters or fewer.');
    const user = await currentUser(); if (!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('report_moderation').insert({report_id:report.id,reviewer_id:user.id,decision,reviewer_note:String(reviewerNote).trim().slice(0,1000),public_communication_approved:!!publicApproved}).select().single();
    if (error) throw error; return data;
  }

  async function publishIncidentUpdate(referenceCode, updateType, message) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    if (!['Progress update','Information request','Resolution update'].includes(updateType)) throw new Error('Choose a valid public update type.');
    const cleanMessage = String(message || '').trim();
    if (cleanMessage.length < 5 || cleanMessage.length > 1200) throw new Error('Public update must be between 5 and 1,200 characters.');
    const user = await currentUser(); if (!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('public_incident_updates').insert({report_id:report.id,author_id:user.id,update_type:updateType,message:cleanMessage}).select().single();
    if (error) throw error; return data;
  }


  async function listStatusHistory(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in first.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('report_status_history').select('id,old_status,new_status,note,created_at,actor_id').eq('report_id', report.id).order('created_at', {ascending:false});
    if (error) throw error; return data || [];
  }

  async function listInvestigationEntries(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in first.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('investigation_entries').select('id,review_stage,findings,limitations,evidence_source,evidence_quality,evidence_assessment,next_action,created_at,author_id').eq('report_id', report.id).order('created_at', {ascending:false});
    if (error) throw error; return data || [];
  }

  async function addInvestigationEntry(referenceCode, entry) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const allowedStages = ['Evidence received','Under examination','More information needed','Review completed'];
    const allowedQuality = ['Not assessed','Clear','Partially clear','Unclear','Unable to inspect'];
    const allowedAssessment = ['Pending','Supports reported observation','Inconclusive','Does not support observation'];
    if (!allowedStages.includes(entry.review_stage) || !allowedQuality.includes(entry.evidence_quality) || !allowedAssessment.includes(entry.evidence_assessment)) throw new Error('Choose valid investigation review values.');
    const clean = {review_stage:entry.review_stage, findings:String(entry.findings||'').trim(), limitations:String(entry.limitations||'').trim(), evidence_source:String(entry.evidence_source||'').trim(), evidence_quality:entry.evidence_quality, evidence_assessment:entry.evidence_assessment, next_action:String(entry.next_action||'').trim()};
    if (clean.findings.length < 5 || clean.findings.length > 1500 || clean.limitations.length > 800 || clean.evidence_source.length > 180 || clean.next_action.length > 500) throw new Error('Investigation entry is outside the allowed field lengths.');
    const { data: report, error: lookupError } = await client.from('community_reports').select('id').eq('reference_code', referenceCode).single();
    if (lookupError) throw lookupError;
    const { data, error } = await client.from('investigation_entries').insert({report_id:report.id,author_id:user.id,...clean}).select().single();
    if (error) throw error; return data;
  }

  async function updateReportStatus(referenceCode, status, note='') {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const statusMap = {'Submitted':'submitted','Under review':'under_review','Acknowledged':'acknowledged','In progress':'in_progress','Resolved':'resolved','Rejected':'rejected'};
    if (!Object.prototype.hasOwnProperty.call(statusMap,status)) throw new Error('Choose a valid report status.');
    const { data, error } = await client.from('community_reports').update({status:statusMap[status]}).eq('reference_code',referenceCode).select('reference_code,status,updated_at').single();
    if (error) throw error; return data;
  }

  async function addVerificationRecord(referenceCode, entry) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const decisions=['Verified','Unable to verify','Rejected — insufficient or contradictory evidence','Needs further investigation'];
    const methods=['Site visit','Reporter follow-up','Independent community confirmation','Document or image review','Other'];
    const findings=String(entry.findings||'').trim(), reviewer_reference=String(entry.reviewer_reference||'').trim();
    if(!decisions.includes(entry.decision)||!methods.includes(entry.method)||findings.length<5||findings.length>1000||reviewer_reference.length>80) throw new Error('Complete a valid verification decision, method and findings.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {data,error}=await client.from('report_verification_records').insert({report_id:report.id,reviewer_id:user.id,decision:entry.decision,method:entry.method,findings,reviewer_reference}).select().single(); if(error) throw error; return data;
  }
  async function listVerificationRecords(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.'); const user=await currentUser(); if(!user) throw new Error('Sign in first.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {data,error}=await client.from('report_verification_records').select('decision,method,findings,reviewer_reference,created_at').eq('report_id',report.id).order('created_at',{ascending:false}); if(error) throw error; return data||[];
  }
  async function addFieldResponse(referenceCode, entry) {
    if (!client) throw new Error('NEXT cloud backend is not configured.'); const user=await currentUser(); if(!user) throw new Error('Sign in with an authorised NEXT administrator account.');
    const stages=['Not started','Team assigned','Visit planned','On site','Action taken','Awaiting follow-up','Ready for closure','Closed']; const closures=['Keep open','Recommend closure'];
    const clean={response_stage:entry.stage,team:String(entry.team||'').trim(),action_summary:String(entry.action||'').trim(),outcome:String(entry.outcome||'').trim(),outstanding_work:String(entry.outstanding||'').trim(),evidence_checked:!!entry.evidenceChecked,community_informed:!!entry.communityInformed,closure_decision:entry.closure};
    if(!stages.includes(clean.response_stage)||!closures.includes(clean.closure_decision)||clean.team.length>100||clean.action_summary.length>1200||clean.outcome.length>1000||clean.outstanding_work.length>800) throw new Error('Check the field response values and length limits.');
    if(clean.closure_decision==='Recommend closure'&&(!clean.evidence_checked||clean.outcome.length<5)) throw new Error('Before recommending closure, record an outcome and confirm evidence review.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {data,error}=await client.from('field_response_entries').insert({report_id:report.id,author_id:user.id,...clean}).select().single(); if(error) throw error; return data;
  }
  async function listFieldResponses(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.'); const user=await currentUser(); if(!user) throw new Error('Sign in first.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {data,error}=await client.from('field_response_entries').select('response_stage,team,action_summary,outcome,outstanding_work,evidence_checked,community_informed,closure_decision,created_at').eq('report_id',report.id).order('created_at',{ascending:false}); if(error) throw error; return data||[];
  }

  async function listFollowedReports() {
    if (!client) return null;
    const user = await currentUser(); if (!user) return [];
    const { data, error } = await client.from('report_follows').select('report_id,created_at,community_reports(reference_code,title,status,community,state,lga,created_at)').order('created_at',{ascending:false});
    if (error) throw error;
    return (data||[]).filter(x=>x.community_reports).map(x=>({referenceCode:x.community_reports.reference_code,title:x.community_reports.title,status:statusLabels[x.community_reports.status]||x.community_reports.status,community:x.community_reports.community,state:x.community_reports.state,lga:x.community_reports.lga,followedAt:x.created_at}));
  }
  async function followReport(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user=await currentUser(); if(!user) throw new Error('Sign in to follow a cloud report.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {error}=await client.from('report_follows').upsert({report_id:report.id,user_id:user.id},{onConflict:'report_id,user_id'}); if(error) throw error; return true;
  }
  async function unfollowReport(referenceCode) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user=await currentUser(); if(!user) throw new Error('Sign in first.');
    const {data:report,error:lookupError}=await client.from('community_reports').select('id').eq('reference_code',referenceCode).single(); if(lookupError) throw lookupError;
    const {error}=await client.from('report_follows').delete().eq('report_id',report.id).eq('user_id',user.id); if(error) throw error; return true;
  }

  async function getMyPharmacy() {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in to your NEXT account first.');
    const { data, error } = await client.from('next_pharmacies').select('id,display_name,address,lga,contact_phone,registration_reference,verification_status,reviewer_note,created_at').eq('owner_id', user.id).maybeSingle();
    if (error) throw error; return data;
  }
  async function registerPharmacy(details) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in to your NEXT account first.');
    const clean = {
      owner_id: user.id,
      display_name: String(details.display_name || '').trim(),
      address: String(details.address || '').trim(),
      lga: String(details.lga || '').trim(),
      contact_phone: String(details.contact_phone || '').trim(),
      registration_reference: String(details.registration_reference || '').trim()
    };
    if (clean.display_name.length < 2 || clean.address.length < 5 || clean.lga.length < 2 || clean.contact_phone.length < 7 || clean.registration_reference.length < 3) throw new Error('Complete all pharmacy registration fields with valid details.');
    const { data, error } = await client.from('next_pharmacies').insert(clean).select('id,display_name,verification_status,created_at').single();
    if (error) throw error; return data;
  }
  async function listApprovedMedicineListings() {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in to view cloud pharmacy listings.');
    const { data, error } = await client.from('next_medicine_listings')
      .select('id,pharmacy_id,medicine_name,active_ingredient,strength,formulation,reported_status,stock_expiry_date,last_reported_at')
      .eq('is_active', true).order('last_reported_at', { ascending: false }).limit(200);
    if (error) throw error;
    const { data: pharmacies, error: pharmacyError } = await client.from('next_approved_pharmacy_directory').select('id,display_name,lga,address');
    if (pharmacyError) throw pharmacyError;
    const directory = new Map((pharmacies || []).map(p => [p.id, p]));
    return (data || []).filter(x => directory.has(x.pharmacy_id)).map(x => {
      const pharmacy = directory.get(x.pharmacy_id);
      return {
        id: x.id, name: pharmacy.display_name, area: pharmacy.lga,
        medicine: x.medicine_name, ingredient: x.active_ingredient || '', strength: x.strength || '',
        form: x.formulation, status: x.reported_status, expiryDate: x.stock_expiry_date || '',
        updatedAt: x.last_reported_at, sample: false, source: 'cloud', verifiedPharmacy: true
      };
    });
  }
  async function addCloudMedicineListing(details) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in first.');
    const pharmacy = await getMyPharmacy();
    if (!pharmacy) throw new Error('Register your pharmacy first.');
    if (pharmacy.verification_status !== 'approved') throw new Error('Your pharmacy registration is still awaiting NEXT administrator verification.');
    const row = {
      pharmacy_id: pharmacy.id, owner_id: user.id,
      medicine_name: String(details.medicine_name || '').trim(),
      active_ingredient: String(details.active_ingredient || '').trim() || null,
      strength: String(details.strength || '').trim() || null,
      formulation: details.formulation, reported_status: details.reported_status || 'Unknown',
      stock_expiry_date: details.stock_expiry_date || null, last_reported_at: new Date().toISOString()
    };
    if (row.medicine_name.length < 2 || !['Tablet','Capsule','Oral liquid','Powder sachet','Cream / ointment','Injection','Other'].includes(row.formulation) || !['Unknown','Reported available','Reported unavailable'].includes(row.reported_status)) throw new Error('Check the medicine name, formulation and availability.');
    if (row.stock_expiry_date && row.stock_expiry_date < new Date().toISOString().slice(0,10)) throw new Error('Stock expiry date cannot be in the past.');
    const { data, error } = await client.from('next_medicine_listings').insert(row).select('id').single();
    if (error) throw error; return data;
  }
  async function updateCloudMedicineStatus(listingId, reportedStatus) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser(); if (!user) throw new Error('Sign in first.');
    if (!['Unknown','Reported available','Reported unavailable'].includes(reportedStatus)) throw new Error('Choose a valid availability status.');
    const { error } = await client.from('next_medicine_listings').update({ reported_status: reportedStatus, last_reported_at: new Date().toISOString() }).eq('id', listingId).eq('owner_id', user.id);
    if (error) throw error; return true;
  }

  // Active-profile check cache (rev F): one profiles round trip per session instead
  // of one per action. RLS re-checks role_status server-side on every write, so
  // this cache only affects client-side latency, never authorization.
  let cachedProfileUserId = null, cachedProfileStatus = null;
  window.addEventListener('next-auth-changed', () => { cachedProfileUserId = null; cachedProfileStatus = null; });
  async function requireActiveCommunityUser() {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const user = await currentUser();
    if (!user) {
      window.NEXT_OPEN_AUTH?.('Please sign in to your NEXT account before using the shared community.');
      throw new Error('Sign in required. Your community action has not been saved.');
    }
    if (cachedProfileUserId === user.id && cachedProfileStatus === 'active') return user;
    const { data, error } = await client.from('profiles').select('role_status').eq('id', user.id).single();
    if (error) throw error;
    if (data?.role_status !== 'active') throw new Error('Your NEXT account is awaiting approval or is not active.');
    cachedProfileUserId = user.id; cachedProfileStatus = data.role_status;
    return user;
  }

  async function listCommunityHub() {
    const user = await requireActiveCommunityUser();
    const [groupsRes, membershipsRes, postsRes, eventsRes, rsvpsRes, requestsRes] = await Promise.all([
      client.from('next_community_groups').select('id,slug,name,area_label,description').eq('is_active', true).order('name'),
      client.from('next_community_memberships').select('group_id,user_id,joined_at'),
      client.from('next_community_posts').select('id,author_id,group_id,post_type,message,area_label,background_style,visibility,is_anonymous,published_at,created_at').eq('moderation_status', 'visible').order('created_at', { ascending: false }).limit(100),
      client.from('next_community_events').select('id,organiser_id,group_id,title,description,area_label,starts_at,status,created_at').eq('status', 'scheduled').gte('starts_at', new Date().toISOString()).order('starts_at').limit(50),
      client.from('next_community_event_rsvps').select('event_id,user_id,response,updated_at'),
      client.from('next_community_join_requests').select('group_id,status').eq('user_id', user.id).eq('status','pending')
    ]);
    for (const result of [groupsRes,membershipsRes,postsRes,eventsRes,rsvpsRes,requestsRes]) if (result.error) throw result.error;
    const memberships = membershipsRes.data || [];
    const rsvps = {};
    for (const row of rsvpsRes.data || []) if (row.user_id === user.id) rsvps[row.event_id] = row.response;
    return {
      loaded: true,
      userId: user.id,
      groups: groupsRes.data || [],
      memberships: memberships.filter(x => x.user_id === user.id).map(x => x.group_id),
      requests: (requestsRes.data || []).map(x => x.group_id),
      posts: postsRes.data || [],
      events: eventsRes.data || [],
      rsvps
    };
  }

  async function createCommunityPost(details) {
    const user = await requireActiveCommunityUser();
    const row = {
      author_id: user.id,
      group_id: details.group_id || null,
      post_type: details.post_type || 'Update',
      message: String(details.message || '').trim(),
      area_label: String(details.area_label || '').trim(),
      background_style: ['plain','sunset','berry','ocean','violet','midnight','mint','rose'].includes(details.background_style) ? details.background_style : 'plain',
      visibility: details.visibility === 'group' ? 'group' : (details.visibility === 'private' ? 'private' : 'public'),
      is_anonymous: details.is_anonymous === true
    };
    if (!['Update','Question','Offer','Announcement'].includes(row.post_type) || row.message.length < 8 || row.message.length > 600 || row.area_label.length > 80) throw new Error('Check the post type, message (8–600 characters) and community label.');
    const { data, error } = await client.from('next_community_posts').insert(row).select('id,author_id,group_id,post_type,message,area_label,background_style,visibility,is_anonymous,published_at,created_at').single();
    if (error) throw error;
    return data;
  }

  async function deleteCommunityPost(postId) {
    await requireActiveCommunityUser();
    const { error } = await client.from('next_community_posts').delete().eq('id', postId);
    if (error) throw error;
    return true;
  }

  async function requestCommunityGroup(groupId, message='') {
    const user = await requireActiveCommunityUser();
    const { error } = await client.from('next_community_join_requests').insert({ group_id: groupId, user_id: user.id, message: String(message).slice(0,500), status: 'pending' });
    if (error) throw error;
    return true;
  }

  async function leaveCommunityGroup(groupId) {
    const user = await requireActiveCommunityUser();
    const { error } = await client.from('next_community_memberships').delete().eq('group_id', groupId).eq('user_id', user.id);
    if (error) throw error;
    return true;
  }

  async function setCommunityRsvp(eventId, response) {
    const user = await requireActiveCommunityUser();
    if (!['Going','Interested','Unable to attend',''].includes(response)) throw new Error('Choose a valid RSVP response.');
    if (!response) {
      const { error } = await client.from('next_community_event_rsvps').delete().eq('event_id', eventId).eq('user_id', user.id);
      if (error) throw error;
    } else {
      const { error } = await client.from('next_community_event_rsvps').upsert({ event_id: eventId, user_id: user.id, response }, { onConflict: 'event_id,user_id' });
      if (error) throw error;
    }
    return true;
  }

  async function createCommunityEvent(details) {
    const user = await requireActiveCommunityUser();
    const parsedStart = Date.parse(details.starts_at);
    if (!Number.isFinite(parsedStart) || parsedStart <= Date.now()) throw new Error('Choose a valid future event date and time.');
    const row = {
      organiser_id: user.id,
      group_id: details.group_id || null,
      title: String(details.title || '').trim(),
      description: String(details.description || '').trim(),
      area_label: String(details.area_label || '').trim(),
      starts_at: new Date(parsedStart).toISOString()
    };
    if (row.title.length < 5 || row.title.length > 120 || row.description.length < 10 || row.description.length > 1200 || row.area_label.length < 2 || row.area_label.length > 120) throw new Error('Enter a valid event title, description and location.');
    const { data, error } = await client.from('next_community_events').insert(row).select('id,organiser_id,group_id,title,description,area_label,starts_at,status,created_at').single();
    if (error) throw error;
    return data;
  }

  function subscribeCommunityChanges(onChange) {
    if (!client) return null;
    const channel = client.channel('next-community-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_posts' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_memberships' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_events' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_event_rsvps' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_join_requests' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_messages' }, onChange)
      .subscribe();
    return channel;
  }

  // v14.2: authenticated, administrator-only adapter for the shared ecosystem record store.
  const ecosystemSources = [
    ['pilot_cohort','next_v13_1_pilot_cohorts'], ['pilot_participant','next_v13_1_pilot_participants'],
    ['partnership','next_v13_2_partners'], ['partnership_engagement','next_v13_2_engagements'],
    ['impact_outcome','next_v13_3_impact_outcomes'], ['service_provider','next_v13_4_providers'],
    ['service_catalogue','next_v13_4_services'], ['service_referral','next_v13_4_referrals'],
    ['provider_feedback','next_v13_4_provider_feedback']
  ];
  const safeLocalRows = key => {
    try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value : []; }
    catch { return []; }
  };
  async function requireEcosystemAdmin() {
    if (!client) throw new Error('NEXT Supabase client is not configured.');
    const user = await currentUser();
    if (!user) throw new Error('Sign in with an authorised NEXT administrator account first.');
    const { data: profile, error } = await client.from('profiles').select('role,role_status').eq('id', user.id).maybeSingle();
    if (error) throw error;
    if (!profile || profile.role !== 'Administrator' || (profile.role_status && !['approved','active'].includes(String(profile.role_status).toLowerCase())))
      throw new Error('This operation requires an approved NEXT Administrator profile.');
    return user;
  }
  async function previewEcosystemMigration() {
    await requireEcosystemAdmin();
    const counts = ecosystemSources.map(([entity,key]) => ({entityType:entity, localKey:key, count:safeLocalRows(key).length}));
    const total = counts.reduce((n,x)=>n+x.count,0);
    return {counts,total,createdAt:new Date().toISOString(),note:'Preview only. No records were uploaded.'};
  }
  async function importLocalEcosystemRecords() {
    const user = await requireEcosystemAdmin();
    const results = [];
    for (const [entity,key] of ecosystemSources) {
      const rows = safeLocalRows(key);
      let uploaded = 0;
      for (let offset=0; offset<rows.length; offset+=50) {
        const batch = rows.slice(offset,offset+50).map((payload,index)=>{
          const rawKey = payload?.id || payload?.reference || payload?.code || payload?.ref || `${key}-${offset+index}`;
          const recordKey = String(rawKey).trim().slice(0,160);
          if (!recordKey) throw new Error(`A ${entity} record has no usable key.`);
          return {entity_type:entity,record_key:recordKey,payload,created_by:user.id,updated_by:user.id};
        });
        const {error} = await client.from('ecosystem_records').upsert(batch,{onConflict:'entity_type,record_key',ignoreDuplicates:true});
        if (error) throw new Error(`${entity} import stopped after ${uploaded} records: ${error.message}`);
        uploaded += batch.length;
      }
      results.push({entityType:entity,localCount:rows.length,submitted:uploaded});
    }
    return {results,total:results.reduce((n,x)=>n+x.submitted,0),completedAt:new Date().toISOString(),note:'Idempotent insert-only import attempted. Existing matching keys were left unchanged.'};
  }
  async function listCloudEcosystemRecords(limit=200) {
    await requireEcosystemAdmin();
    const {data,error} = await client.from('ecosystem_records').select('id,entity_type,record_key,created_at,updated_at').order('updated_at',{ascending:false}).limit(Math.min(500,Math.max(1,Number(limit)||200)));
    if(error) throw error;
    return data || [];
  }
  // v14.3: authenticated administrator cloud reads with payloads for the unified workspace.
  async function readCloudEcosystemWorkspace(options={}) {
    await requireEcosystemAdmin();
    const limit=Math.min(500,Math.max(1,Number(options.limit)||300));
    let query=client.from('ecosystem_records').select('id,entity_type,record_key,payload,created_at,updated_at').order('updated_at',{ascending:false}).limit(limit);
    if(options.entityType && ecosystemSources.some(([entity])=>entity===options.entityType)) query=query.eq('entity_type',options.entityType);
    const {data,error}=await query;
    if(error) throw error;
    return data||[];
  }
  async function subscribeEcosystemRecordChanges(onChange,onStatus=()=>{}) {
    await requireEcosystemAdmin();
    const channel=client.channel('next-ecosystem-records-v143')
      .on('postgres_changes',{event:'*',schema:'public',table:'ecosystem_records'},payload=>onChange(payload))
      .subscribe(status=>onStatus(status));
    return ()=>client.removeChannel(channel);
  }
  // v14.4: authenticated administrator writes to the shared ecosystem store.
  async function saveCloudEcosystemRecord({entityType,recordKey,payload}) {
    const user=await requireEcosystemAdmin();
    if(!ecosystemSources.some(([entity])=>entity===entityType)) throw new Error('Unsupported ecosystem record category.');
    const key=String(recordKey||'').trim();
    if(!key||key.length>160) throw new Error('Record key must contain 1–160 characters.');
    if(!payload||typeof payload!=='object'||Array.isArray(payload)) throw new Error('Record payload must be a JSON object.');
    const serialized=JSON.stringify(payload);
    if(serialized.length>50000) throw new Error('Record payload exceeds the 50 KB limit.');
    const row={entity_type:entityType,record_key:key,payload,created_by:user.id,updated_by:user.id};
    const {data,error}=await client.from('ecosystem_records').upsert(row,{onConflict:'entity_type,record_key'}).select('id,entity_type,record_key,created_at,updated_at').single();
    if(error) throw error;
    return data;
  }
  async function deleteCloudEcosystemRecord({entityType,recordKey}) {
    await requireEcosystemAdmin();
    if(!ecosystemSources.some(([entity])=>entity===entityType)) throw new Error('Unsupported ecosystem record category.');
    const key=String(recordKey||'').trim();
    if(!key) throw new Error('Record key is required.');
    const {error,count}=await client.from('ecosystem_records').delete({count:'exact'}).eq('entity_type',entityType).eq('record_key',key);
    if(error) throw error;
    return {deleted:count??null,entityType,recordKey:key};
  }
  // v14.5: conservative two-way workspace sync. Existing local/cloud records are never overwritten.
  async function syncEcosystemWorkspace(options={}) {
    const user = await requireEcosystemAdmin();
    const maxPerCategory = Math.min(1000, Math.max(1, Number(options.maxPerCategory)||500));
    const report = [];
    for (const [entityType, storageKey] of ecosystemSources) {
      const localRows = safeLocalRows(storageKey);
      const keyOf = (row, index) => String(row?.id || row?.reference || row?.code || row?.ref || `${storageKey}-${index}`).trim().slice(0,160);
      const localByKey = new Map();
      let duplicateLocalKeys = 0;
      localRows.forEach((row,index)=>{const key=keyOf(row,index);if(localByKey.has(key)){duplicateLocalKeys++;return;}localByKey.set(key,row);});
      const {data: cloudRows, error: readError} = await client.from('ecosystem_records')
        .select('record_key,payload').eq('entity_type',entityType).order('updated_at',{ascending:false}).limit(maxPerCategory);
      if (readError) throw new Error(`${entityType}: cloud read failed: ${readError.message}`);
      const cloudByKey = new Map((cloudRows||[]).map(row=>[String(row.record_key),row.payload]));
      const toPush = [];
      let pulled=0, conflicts=0;
      for (const [key,payload] of localByKey) {
        if (!key) continue;
        if (!cloudByKey.has(key)) toPush.push({entity_type:entityType,record_key:key,payload,created_by:user.id,updated_by:user.id});
        else if (JSON.stringify(cloudByKey.get(key)) !== JSON.stringify(payload)) conflicts++;
      }
      for (const [key,payload] of cloudByKey) {
        if (!localByKey.has(key)) { localRows.unshift(payload); pulled++; }
      }
      // Cloud insert-only: never replace an existing key, including a concurrent insert.
      for (let offset=0; offset<toPush.length; offset+=50) {
        const {error} = await client.from('ecosystem_records').upsert(toPush.slice(offset,offset+50),{onConflict:'entity_type,record_key',ignoreDuplicates:true});
        if (error) throw new Error(`${entityType}: cloud write failed after ${offset} new records: ${error.message}`);
      }
      if (pulled) {
        try { const serialized=JSON.stringify(localRows); if(serialized.length>4_000_000) throw new Error('Local category exceeds the 4 MB safety limit.'); localStorage.setItem(storageKey, serialized); }
        catch { throw new Error(`${entityType}: cloud records were read, but local storage could not be updated. Free browser storage and retry.`); }
      }
      report.push({entityType,localBefore:localRows.length,cloudBefore:cloudByKey.size,pushed:toPush.length,pulled,conflicts,duplicateLocalKeys,limited:cloudRows?.length===maxPerCategory});
    }
    return {report,completedAt:new Date().toISOString(),policy:'Insert missing records in either direction; never overwrite conflicts. Resolve conflicts manually in the cloud record editor.',note:'A maximum of '+maxPerCategory+' cloud records per category was inspected. Local records remain in this browser. Duplicate local keys are reported and the first local occurrence is used for comparison.'};
  }

  // v14.22: focused cloud sync for the service access network. Administrator-only
  // because the shared ecosystem_records table is intentionally admin-scoped.
  async function syncServiceEcosystemWorkspace(options = {}) {
    const user = await requireEcosystemAdmin();
    const maxPerCategory = Math.min(1000, Math.max(1, Number(options.maxPerCategory) || 500));
    const categories = [
      ['service_provider','next_v13_4_providers'],
      ['service_catalogue','next_v13_4_services'],
      ['service_referral','next_v13_4_referrals'],
      ['provider_feedback','next_v13_4_provider_feedback']
    ];
    const report = [];
    const conflictDetails = [];
    for (const [entityType, storageKey] of categories) {
      const local = safeLocalRows(storageKey);
      const localByKey = new Map();
      const duplicateKeys = [];
      local.forEach((row, index) => {
        const key = String(row?.id || row?.reference || row?.code || `${storageKey}-${index}`).trim().slice(0,160);
        if (!key) return;
        if (localByKey.has(key)) { duplicateKeys.push(key); return; }
        localByKey.set(key, row);
      });
      const { data: cloudRows, error: readError } = await client.from('ecosystem_records')
        .select('record_key,payload,updated_at').eq('entity_type',entityType)
        .order('updated_at',{ascending:false}).limit(maxPerCategory);
      if (readError) throw new Error(`${entityType}: cloud read failed: ${readError.message}`);
      const cloudByKey = new Map((cloudRows || []).map(row => [String(row.record_key), row]));
      const toPush = [];
      let pulled = 0, conflicts = 0;
      for (const [key, payload] of localByKey) {
        const cloudRow = cloudByKey.get(key);
        if (!cloudRow) toPush.push({entity_type:entityType,record_key:key,payload,created_by:user.id,updated_by:user.id});
        else if (JSON.stringify(cloudRow.payload) !== JSON.stringify(payload)) {
          conflicts++;
          if (conflictDetails.length < 100) conflictDetails.push({entityType,recordKey:key,local:payload,cloud:cloudRow.payload,cloudUpdatedAt:cloudRow.updated_at});
        }
      }
      const merged = [...local];
      for (const [key, cloudRow] of cloudByKey) {
        if (!localByKey.has(key)) { merged.push(cloudRow.payload); pulled++; }
      }
      // Insert-only upload prevents a stale browser copy from overwriting cloud data.
      for (let offset = 0; offset < toPush.length; offset += 50) {
        const { error } = await client.from('ecosystem_records').upsert(toPush.slice(offset, offset + 50),
          {onConflict:'entity_type,record_key',ignoreDuplicates:true});
        if (error) throw new Error(`${entityType}: upload failed after ${offset} new records: ${error.message}`);
      }
      if (pulled) {
        try {
          const serialized = JSON.stringify(merged);
          if (serialized.length > 4_000_000) throw new Error('Local cache exceeds the 4 MB safety limit.');
          localStorage.setItem(storageKey, serialized);
        } catch (error) {
          throw new Error(`${entityType}: cloud records were read, but the local cache could not be updated. ${error.message || ''}`);
        }
      }
      report.push({entityType,local:local.length,cloud:cloudByKey.size,pushed:toPush.length,pulled,conflicts,duplicateLocalKeys:duplicateKeys.length,duplicateKeys,limited:cloudRows?.length===maxPerCategory});
    }
    return {report,conflicts:conflictDetails,conflictsTruncated:conflictDetails.length===100,completedAt:new Date().toISOString(),policy:'Missing records are merged in either direction. Existing-key conflicts are never overwritten automatically; inspect the included local/cloud snapshots before resolving them.',note:`Compared up to ${maxPerCategory} cloud records per category. Local records remain available in this browser.`};
  }

  // v14.25: secure administrator-only referral workflow with an immutable status trail.
  const referralStatuses = ['prepared','referred','accepted','completed','declined','cancelled'];
  async function listPublicServiceDirectory(filters = {}) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    let query = client.from('next_public_service_directory')
      .select('provider_key,name,category,area,description,operating,services,published_at')
      .eq('is_published', true).order('name', { ascending: true }).limit(200);
    const category = String(filters.category || '').trim();
    const area = String(filters.area || '').trim();
    if (category) query = query.eq('category', category);
    if (area) query = query.ilike('area', `%${area.replace(/[%,]/g, '')}%`);
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  // Publishing is deliberately not implemented through the public client until
  // the administrator source-record mapping and approval checks are verified.
  async function reconcilePublicServiceDirectory() {
    await requireEcosystemAdmin();
    throw new Error('Public directory reconciliation is not available in this build. No provider listings were changed.');
  }
  async function publishVerifiedServiceProviders() {
    return reconcilePublicServiceDirectory();
  }

  async function createServiceReferral({serviceId, code, status='prepared'}) {
    const user = await requireEcosystemAdmin();
    const safeCode = String(code || '').trim();
    if (!/^[A-Za-z0-9_-]{3,24}$/.test(safeCode)) throw new Error('Referral code must contain 3–24 letters, numbers, underscores or hyphens.');
    if (!referralStatuses.includes(status)) throw new Error('Unsupported referral status.');
    const {data: services, error: serviceError} = await client.from('ecosystem_records').select('record_key,payload').eq('entity_type','service_catalogue').limit(500);
    if (serviceError) throw serviceError;
    const service = (services||[]).find(x => String(x.record_key) === String(serviceId));
    if (!service) throw new Error('The selected service is not available in the NEXT cloud.');
    const {data: duplicate, error: duplicateError} = await client.from('ecosystem_records').select('record_key').eq('entity_type','service_referral').eq('record_key',safeCode).maybeSingle();
    if (duplicateError) throw duplicateError;
    if (duplicate) throw new Error('That referral code already exists.');
    const now = new Date().toISOString();
    const payload = {id:safeCode,serviceId:String(serviceId),code:safeCode,status,createdAt:now,updatedAt:now,createdBy:user.id,statusHistory:[{status,at:now,by:user.id}]};
    await saveCloudEcosystemRecord({entityType:'service_referral',recordKey:safeCode,payload});
    return payload;
  }
  async function updateServiceReferralStatus({referralCode,status}) {
    const user = await requireEcosystemAdmin();
    if (!referralStatuses.includes(status)) throw new Error('Unsupported referral status.');
    const key = String(referralCode||'').trim();
    const {data: row,error} = await client.from('ecosystem_records').select('payload').eq('entity_type','service_referral').eq('record_key',key).maybeSingle();
    if (error) throw error;
    if (!row?.payload) throw new Error('Referral record was not found in the NEXT cloud.');
    const old = row.payload;
    const allowed = {prepared:['referred','cancelled'],referred:['accepted','declined','cancelled'],accepted:['completed','declined','cancelled'],completed:[],declined:[],cancelled:[]};
    if (old.status !== status && !(allowed[old.status]||[]).includes(status)) throw new Error(`Cannot move a ${old.status} referral to ${status}.`);
    if (old.status === status) return old;
    const now = new Date().toISOString();
    const payload = {...old,status,updatedAt:now,statusHistory:[...(Array.isArray(old.statusHistory)?old.statusHistory:[]),{status,at:now,by:user.id}]};
    await saveCloudEcosystemRecord({entityType:'service_referral',recordKey:key,payload});
    return payload;
  }
  async function listServiceReferrals() {
    await requireEcosystemAdmin();
    const {data,error} = await client.from('ecosystem_records').select('record_key,payload,updated_at').eq('entity_type','service_referral').order('updated_at',{ascending:false}).limit(500);
    if (error) throw error;
    return (data||[]).map(x=>x.payload);
  }

  // v14.27: secure in-app delivery to provider accounts explicitly linked by an administrator.
  async function sendProviderReferralNotification({referralCode, providerUserId, message=''}) {
    const admin = await requireEcosystemAdmin();
    const code = String(referralCode || '').trim();
    const recipient = String(providerUserId || '').trim();
    if (!/^[A-Za-z0-9_-]{3,24}$/.test(code)) throw new Error('Enter a valid referral code.');
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(recipient)) throw new Error('A valid, verified provider account ID is required.');
    const {data: referral,error: referralError} = await client.from('ecosystem_records').select('payload').eq('entity_type','service_referral').eq('record_key',code).maybeSingle();
    if (referralError) throw referralError;
    if (!referral?.payload) throw new Error('Referral was not found in the cloud.');
    const body = String(message || '').trim().slice(0,1000);
    const {data,error} = await client.from('next_provider_notifications').insert({
      recipient_user_id: recipient, referral_code: code, service_label: String(referral.payload.serviceName || referral.payload.serviceTitle || referral.payload.serviceId || 'NEXT service referral').slice(0,160),
      message: body, created_by: admin.id
    }).select('id,referral_code,service_label,message,created_at').single();
    if (error) throw error;
    return data;
  }
  async function listMyProviderNotifications() {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to view provider notifications.');
    const {data,error} = await client.from('next_provider_notifications').select('id,referral_code,service_label,message,read_at,created_at').order('created_at',{ascending:false}).limit(100);
    if (error) throw error;
    return data || [];
  }
  async function markProviderNotificationRead(notificationId) {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to update provider notifications.');
    const id = String(notificationId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid notification ID.');
    const {data,error} = await client.from('next_provider_notifications').update({read_at:new Date().toISOString()}).eq('id',id).select('id,read_at').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Notification was not found or does not belong to this account.');
    return data;
  }

  // v14.29: provider responses are separate immutable records; providers never edit admin-owned referrals.
  async function submitProviderReferralResponse({notificationId, response, message=''}) {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to respond to a referral.');
    const id = String(notificationId || '').trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) throw new Error('Invalid notification.');
    if (!['accepted','declined','more_information'].includes(response)) throw new Error('Choose a valid referral response.');
    const note = String(message || '').trim().slice(0,1000);
    const {data,error} = await client.from('next_provider_referral_responses').insert({notification_id:id,provider_user_id:user.id,response,message:note}).select('id,notification_id,response,message,created_at').single();
    if (error) throw error;
    return data;
  }
  async function listMyProviderReferralResponses() {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to view referral responses.');
    const {data,error} = await client.from('next_provider_referral_responses').select('id,notification_id,response,message,created_at').eq('provider_user_id',user.id).order('created_at',{ascending:false}).limit(100);
    if (error) throw error; return data || [];
  }

  // v14.30: administrator review of immutable provider responses.
  async function listProviderReferralResponsesForAdmin() {
    await requireEcosystemAdmin();
    const {data,error} = await client.from('next_provider_referral_responses')
      .select('id,notification_id,provider_user_id,response,message,created_at')
      .order('created_at',{ascending:false}).limit(500);
    if (error) throw error;
    const rows = data || [];
    const ids = [...new Set(rows.map(x=>x.notification_id))];
    if (!ids.length) return [];
    const {data: notices,error: noticeError} = await client.from('next_provider_notifications')
      .select('id,referral_code,service_label,recipient_user_id,message,created_at')
      .in('id',ids);
    if (noticeError) throw noticeError;
    const byId = new Map((notices||[]).map(x=>[x.id,x]));
    return rows.map(x=>({...x,notification:byId.get(x.notification_id)||null}));
  }

  async function saveMyLearningRecord(recordType, recordKey, payload) {
    if (!client) throw new Error("NEXT cloud backend is not configured.");
    const user = await currentUser();
    if (!user) throw new Error("Sign in to save learning progress to your NEXT account.");
    const allowed = ["diagnostic", "tutorial_progress", "learning_plan"];
    if (!allowed.includes(recordType)) throw new Error("Unsupported learning record type.");
    const safePayload = JSON.parse(JSON.stringify(payload || {}));
    const { data, error } = await client.from("learning_records").upsert({
      user_id: user.id, record_type: recordType, record_key: String(recordKey).slice(0,120),
      payload: safePayload, updated_at: new Date().toISOString()
    }, { onConflict: "user_id,record_type,record_key" }).select("id,record_type,record_key,payload,updated_at").single();
    if (error) throw error;
    return data;
  }
  async function listMyLearningRecords() {
    if (!client) return null;
    const user = await currentUser();
    if (!user) return [];
    const { data, error } = await client.from("learning_records")
      .select("record_type,record_key,payload,updated_at")
      .eq("user_id", user.id).order("updated_at", { ascending: false }).limit(250);
    if (error) throw error;
    return data || [];
  }
  async function saveMyLearningWorkspace(payload) {
    return saveMyLearningRecord("learning_plan", "workspace", payload);
  }
  async function loadMyWorkspace(workspaceKey) {
    if (!client) throw new Error("NEXT cloud backend is not configured.");
    const user = await currentUser();
    if (!user) throw new Error("Sign in to load your saved NEXT settings.");
    const { data, error } = await client.from("next_user_workspace")
      .select("payload,updated_at").eq("user_id", user.id)
      .eq("workspace_key", String(workspaceKey).slice(0,80)).maybeSingle();
    if (error) throw error;
    return data || null;
  }

  // v14.21: account-owned service request workspace. Uses next_user_workspace RLS.
  async function loadMyServiceRequests() {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to load your service requests from the NEXT cloud.');
    const row = await loadMyWorkspace('service_requests');
    const payload = row?.payload || {};
    return Array.isArray(payload.requests) ? payload.requests : [];
  }
  async function saveMyServiceRequests(requests) {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to save service requests to your NEXT account.');
    if (!Array.isArray(requests) || requests.length > 500) throw new Error('Service request list is invalid or exceeds 500 records.');
    const safe = requests.map(r => ({
      id: String(r.id || '').slice(0,64), category: String(r.category || '').slice(0,80),
      provider: String(r.provider || '').slice(0,120), contact: String(r.contact || '').slice(0,160),
      method: String(r.method || '').slice(0,40), area: String(r.area || '').slice(0,120),
      details: String(r.details || '').slice(0,1200), status: String(r.status || 'Prepared').slice(0,40),
      createdAt: r.createdAt || new Date().toISOString(), updatedAt: r.updatedAt || new Date().toISOString()
    }));
    const bytes = JSON.stringify({requests:safe}).length;
    if (bytes > 45000) throw new Error('Service requests exceed the 45 KB account workspace limit. Remove older records or shorten notes.');
    return saveMyWorkspace('service_requests', {requests:safe, updatedAt:new Date().toISOString()});
  }

  async function listFollowedActivity() {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to view your notification activity.');
    const followed = await listFollowedReports();
    const items = (followed || []).map((r, i) => ({
      id: `follow:${r.referenceCode}`,
      kind: 'Status',
      title: 'Following a community report',
      reportTitle: r.title || 'Community report',
      referenceCode: r.referenceCode,
      body: `You are following this report. Current status: ${r.status || 'Submitted'}.`,
      at: r.followedAt || null
    }));
    // v14.40.0: followed incidents also surface here (in-app activity only —
    // no push/SMS/email is claimed). A pending 0028 must not break the inbox.
    try {
      const incidents = await listFollowedIncidents();
      for (const inc of incidents || []) {
        items.push({
          id: `incident:${inc.referenceCode}`,
          kind: 'Community',
          subkind: 'Incident',
          title: 'Following a community incident',
          incidentRef: inc.referenceCode,
          body: `${inc.referenceCode} · ${inc.title} — current status: ${inc.status}.`,
          at: inc.followedAt || null
        });
      }
    } catch (e) { if (!incidentPending(e)) throw e; }
    return items;
  }

  async function loadNotificationState() {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to load notification preferences and read status.');
    const [{ data: state, error: stateError }, workspace] = await Promise.all([
      client.from('next_notification_state').select('notification_key,read_at').eq('user_id', user.id),
      loadMyWorkspace('notification_preferences')
    ]);
    if (stateError) throw stateError;
    return {
      readIds: (state || []).filter(x => x.read_at).map(x => x.notification_key),
      preferences: workspace?.payload || null
    };
  }

  async function saveNotificationState(readIds, preferences) {
    const user = await currentUser();
    if (!user) throw new Error('Sign in to save notification changes to your account.');
    const ids = [...new Set((readIds || []).map(x => String(x).slice(0,180)))].slice(0,1000);
    const { data: existing, error: readError } = await client.from('next_notification_state')
      .select('notification_key').eq('user_id', user.id);
    if (readError) throw readError;
    const wanted = new Set(ids);
    const remove = (existing || []).map(x => x.notification_key).filter(x => !wanted.has(x));
    if (remove.length) {
      const { error } = await client.from('next_notification_state').delete()
        .eq('user_id', user.id).in('notification_key', remove);
      if (error) throw error;
    }
    if (ids.length) {
      const rows = ids.map(notification_key => ({ user_id: user.id, notification_key, read_at: new Date().toISOString() }));
      const { error } = await client.from('next_notification_state').upsert(rows, { onConflict: 'user_id,notification_key' });
      if (error) throw error;
    }
    if (preferences) await saveMyWorkspace('notification_preferences', preferences);
    return true;
  }

  async function saveMyWorkspace(workspaceKey, payload) {
    if (!client) throw new Error("NEXT cloud backend is not configured.");
    const user = await currentUser();
    if (!user) throw new Error("Sign in to save your NEXT settings to the cloud.");
    const safePayload = JSON.parse(JSON.stringify(payload || {}));
    if (JSON.stringify(safePayload).length > 50000) throw new Error("Workspace settings exceed the 50 KB limit.");
    const { data, error } = await client.from("next_user_workspace").upsert({
      user_id: user.id, workspace_key: String(workspaceKey).slice(0,80),
      payload: safePayload, updated_at: new Date().toISOString()
    }, { onConflict: "user_id,workspace_key" }).select("workspace_key,payload,updated_at").single();
    if (error) throw error;
    return data;
  }
  // ------------------------------------------------------------------
  // ---- v14.36.0 social feed extras: post media, reactions, comments ----
  // Requires migration 0024 (next_post_media / next_post_reactions / next_post_comments
  // + storage bucket next-community-media) — PENDING USER APPLICATION. When the tables do
  // not exist yet, listFeedExtras returns null and the UI disables those controls honestly.
  async function listFeedExtras(postIds) {
    const user = await requireActiveCommunityUser();
    const ids = (Array.isArray(postIds) ? postIds : []).map(String).filter(Boolean).slice(0, 100);
    const empty = { media: {}, reactions: {}, comments: {} };
    if (!ids.length) return empty;
    const [mediaRes, reactRes, commRes] = await Promise.all([
      client.from('next_post_media').select('id,post_id,storage_path,media_type,caption,position').in('post_id', ids).order('position'),
      client.from('next_post_reactions').select('post_id,user_id,reaction').in('post_id', ids),
      client.from('next_post_comments').select('id,post_id,author_id,body,created_at').in('post_id', ids).order('created_at')
    ]);
    const firstErr = mediaRes.error || reactRes.error || commRes.error;
    if (firstErr) { if (firstErr.code === '42P01') return null; throw firstErr; } // undefined table -> migration pending
    const media = {};
    for (const m of (mediaRes.data || [])) {
      const { data: signed, error: se } = await client.storage.from('next-community-media').createSignedUrl(m.storage_path, 300);
      (media[m.post_id] ||= []).push({ id: m.id, src: (!se && signed && signed.signedUrl) || '', caption: m.caption || '', type: m.media_type || '' });
    }
    const reactions = {};
    for (const r of (reactRes.data || [])) {
      const cur = reactions[r.post_id] || { count: 0, mine: false };
      cur.count++; if (r.user_id === user.id) cur.mine = true;
      reactions[r.post_id] = cur;
    }
    const comments = {};
    for (const c of (commRes.data || [])) {
      const cur = comments[c.post_id] || { count: 0, items: [] };
      cur.items.push({ id: c.id, author_id: c.author_id, body: c.body, created_at: c.created_at });
      cur.count = cur.items.length;
      comments[c.post_id] = cur;
    }
    return { media, reactions, comments };
  }

  async function uploadPostMedia(postId, files, onProgress) {
    const user = await requireActiveCommunityUser();
    const accepted = ['image/jpeg', 'image/png', 'image/webp'];
    const list = (files || []).slice(0, 3);
    for (const f of list) {
      if (!accepted.includes(f.type)) throw new Error('Post photos must be JPG, PNG or WebP.');
      if (f.size > 5 * 1024 * 1024) throw new Error('Each photo must be 5 MB or smaller.');
    }
    const uploaded = [];
    const rows = [];
    try {
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[f.type];
        const path = `${user.id}/${postId}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await client.storage.from('next-community-media').upload(path, f, { contentType: f.type, upsert: false,
          onUploadProgress: (evt) => { if (typeof onProgress === 'function') { const pct = evt && evt.total ? Math.round((evt.loaded / evt.total) * 100) : null; try { onProgress(i, pct, list.length); } catch {} } } });
        if (upErr) throw upErr;
        uploaded.push(path);
        const { data: row, error: rowErr } = await client.from('next_post_media').insert({
          post_id: postId, owner_id: user.id, storage_path: path, media_type: f.type, caption: null, position: i
        }).select('id,post_id,storage_path,media_type,caption,position').single();
        if (rowErr) throw rowErr;
        rows.push(row);
      }
      return rows;
    } catch (err) {
      if (uploaded.length) await client.storage.from('next-community-media').remove(uploaded).catch(() => {});
      if (rows.length) await client.from('next_post_media').delete().in('id', rows.map(r => r.id)).catch(() => {});
      throw err;
    }
  }

  async function togglePostReaction(postId, like) {
    const user = await requireActiveCommunityUser();
    if (like) {
      const { error } = await client.from('next_post_reactions').insert({ post_id: postId, user_id: user.id, reaction: 'like' });
      if (error && error.code !== '23505') throw error; // duplicate like is fine
      return true;
    }
    const { error } = await client.from('next_post_reactions').delete().eq('post_id', postId).eq('user_id', user.id);
    if (error) throw error;
    return false;
  }

  async function addPostComment(postId, body) {
    const user = await requireActiveCommunityUser();
    const clean = String(body || '').trim();
    if (!clean || clean.length > 1000) throw new Error('Comment must be 1–1000 characters.');
    const { data, error } = await client.from('next_post_comments').insert({ post_id: postId, author_id: user.id, body: clean })
      .select('id,post_id,author_id,body,created_at').single();
    if (error) throw error;
    return data;
  }

  // v14.36.0 / migration 0025: UPDATE is granted on (body, updated_at) only —
  // this function writes exactly those two columns and never touches
  // id / post_id / author_id / created_at.
  async function editPostComment(commentId, body) {
    const user = await requireActiveCommunityUser();
    const clean = String(body || '').trim();
    if (!clean || clean.length > 1000) throw new Error('Comment must be 1–1000 characters.');
    const { data, error } = await client.from('next_post_comments')
      .update({ body: clean, updated_at: new Date().toISOString() })
      .eq('id', commentId).eq('author_id', user.id)
      .select('id,post_id,author_id,body,created_at,updated_at').single();
    if (error) throw error;
    return data;
  }


  // v14.32.0 — Community Voice (proposals, votes, comments, follows,
  // status history). All reads/writes go through the same RLS-protected
  // client; there is deliberately no local-only publishing fallback.
  // ------------------------------------------------------------------
  const cvRef = ref; // v16.1.0: same generic 8-character reference format
  const PROPOSAL_STATUSES = ['draft','submitted','under_discussion','open_for_voting','community_priority','awaiting_response','accepted','rejected','completed','archived'];
  const PROPOSAL_CATEGORIES = ['Drainage','Roads','Water','Waste','Electricity','Public facility','Safety concern','Health access','Education','Other'];
  // owner_id is deliberately never selected by these methods: anonymous proposals
  // must not expose their owner's identity through API responses (RLS still stores it).
  const PROPOSAL_COLUMNS = 'id,reference_code,title,description,category,state,lga,community,related_report_id,is_anonymous,status,created_at,updated_at';

  function mapProposal(p, extras = {}) {
    const totals = (extras.totals && extras.totals[p.id]) || { vote_count: 0, support_count: 0, oppose_count: 0 };
    return {
      id: p.reference_code, uuid: p.id, referenceCode: p.reference_code,
      title: p.title, description: p.description, category: p.category,
      state: p.state, lga: p.lga, community: p.community,
      area: `${p.community}, ${p.lga}, ${p.state}`,
      isAnonymous: !!p.is_anonymous, status: p.status,
      relatedReportId: p.related_report_id || null,
      createdAt: p.created_at, updatedAt: p.updated_at,
      voteCount: Number(totals.vote_count || 0),
      supportCount: Number(totals.support_count || 0),
      opposeCount: Number(totals.oppose_count || 0),
      myVote: extras.myVotes ? (extras.myVotes[p.id] !== undefined ? extras.myVotes[p.id] : null) : null,
      followed: !!(extras.myFollows && extras.myFollows[p.id]),
      commentCount: (extras.commentCounts && extras.commentCounts[p.id]) || 0,
      source: 'cloud'
    };
  }

  async function enrichProposals(user, proposals) {
    const ids = proposals.map(p => p.id);
    const empty = { totals: {}, myVotes: {}, myFollows: {}, commentCounts: {} };
    if (!ids.length) return empty;
    const [totalsRes, votesRes, followsRes, commentsRes] = await Promise.all([
      client.from('next_proposal_vote_totals').select('proposal_id,vote_count,support_count,oppose_count').in('proposal_id', ids),
      client.from('next_proposal_votes').select('proposal_id,support').eq('user_id', user.id).in('proposal_id', ids),
      client.from('next_proposal_follows').select('proposal_id').eq('user_id', user.id).in('proposal_id', ids),
      client.from('next_proposal_comments').select('proposal_id').in('proposal_id', ids).limit(5000)
    ]);
    for (const r of [totalsRes, votesRes, followsRes, commentsRes]) if (r.error) throw r.error;
    const totals = {}, myVotes = {}, myFollows = {}, commentCounts = {};
    for (const row of totalsRes.data || []) totals[row.proposal_id] = row;
    for (const row of votesRes.data || []) myVotes[row.proposal_id] = row.support;
    for (const row of followsRes.data || []) myFollows[row.proposal_id] = true;
    for (const row of commentsRes.data || []) commentCounts[row.proposal_id] = (commentCounts[row.proposal_id] || 0) + 1;
    return { totals, myVotes, myFollows, commentCounts };
  }

  async function listProposals(filters = {}) {
    const user = await requireActiveCommunityUser();
    let q = client.from('next_community_proposals').select(PROPOSAL_COLUMNS).order('created_at', { ascending: false }).limit(200);
    if (filters.category) q = q.eq('category', filters.category);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.state) q = q.eq('state', filters.state);
    if (filters.lga) q = q.eq('lga', filters.lga);
    if (filters.community) q = q.eq('community', filters.community);
    if (filters.q) {
      const needle = String(filters.q).replace(/[%_,]/g, '').trim();
      if (needle) q = q.or(`title.ilike.%${needle}%,description.ilike.%${needle}%,community.ilike.%${needle}%`);
    }
    const { data, error } = await q;
    if (error) throw error;
    const extras = await enrichProposals(user, data || []);
    return (data || []).map(p => mapProposal(p, extras));
  }

  async function getProposal(referenceCode) {
    const user = await requireActiveCommunityUser();
    const code = String(referenceCode || '').trim();
    const { data, error } = await client.from('next_community_proposals').select(PROPOSAL_COLUMNS).eq('reference_code', code).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Proposal not found. It may be a private draft.');
    const extras = await enrichProposals(user, [data]);
    return mapProposal(data, extras);
  }

  async function createProposal(details) {
    const user = await requireActiveCommunityUser();
    const title = String(details.title || '').trim();
    const description = String(details.description || '').trim();
    const category = String(details.category || '');
    const state = String(details.state || '').trim();
    const lga = String(details.lga || '').trim();
    const community = String(details.community || '').trim();
    if (title.length < 4 || title.length > 160) throw new Error('Proposal title must be between 4 and 160 characters.');
    if (description.length < 20 || description.length > 5000) throw new Error('Proposal description must be between 20 and 5000 characters.');
    if (!PROPOSAL_CATEGORIES.includes(category)) throw new Error('Choose a valid proposal category.');
    if (state.length < 2 || lga.length < 2 || community.length < 2) throw new Error('State, LGA and community are required.');
    const row = {
      reference_code: cvRef(), owner_id: user.id, title, description, category,
      state, lga, community,
      related_report_id: details.relatedReportId || null,
      is_anonymous: !!details.isAnonymous,
      status: details.asDraft ? 'draft' : 'submitted'
    };
    const { data, error } = await client.from('next_community_proposals').insert(row).select(PROPOSAL_COLUMNS).single();
    if (error) throw error;
    return mapProposal(data, {});
  }

  async function updateProposal(proposalId, patch) {
    await requireActiveCommunityUser();
    const allowed = {};
    for (const key of ['title','description','category','state','lga','community','is_anonymous','related_report_id']) {
      if (patch[key] !== undefined) allowed[key] = patch[key];
    }
    if (!Object.keys(allowed).length) throw new Error('Nothing to update.');
    if (allowed.title !== undefined) {
      allowed.title = String(allowed.title).trim();
      if (allowed.title.length < 4 || allowed.title.length > 160) throw new Error('Proposal title must be between 4 and 160 characters.');
    }
    if (allowed.description !== undefined) {
      allowed.description = String(allowed.description).trim();
      if (allowed.description.length < 20 || allowed.description.length > 5000) throw new Error('Proposal description must be between 20 and 5000 characters.');
    }
    if (allowed.category !== undefined && !PROPOSAL_CATEGORIES.includes(allowed.category)) throw new Error('Choose a valid proposal category.');
    // RLS limits this update to the owner while the proposal is a draft, or to NEXT admins.
    const { data, error } = await client.from('next_community_proposals').update(allowed).eq('id', proposalId).select(PROPOSAL_COLUMNS).single();
    if (error) throw error;
    return mapProposal(data, {});
  }

  async function voteProposal(proposalId, support) {
    const user = await requireActiveCommunityUser();
    if (typeof support !== 'boolean') throw new Error('A vote must be support or oppose.');
    // One vote per user per proposal is enforced by the composite PK
    // (proposal_id, user_id), so a second row is impossible server-side.
    // A plain INSERT is attempted first: PostgREST's .upsert() expands to
    // ON CONFLICT ... DO UPDATE SET <every payload column>, which requires
    // UPDATE privilege on proposal_id/user_id as well — migration 0022 grants
    // only the column-level `update (support)` (0021 hardening), so an upsert
    // is rejected with 42501 / HTTP 403. If the vote already exists (unique
    // violation 23505), flip `support` with a plain UPDATE, which the
    // column-level grant and the RLS UPDATE policy both permit.
    const { error: insertError } = await client.from('next_proposal_votes')
      .insert({ proposal_id: proposalId, user_id: user.id, support });
    if (insertError) {
      if (insertError.code !== '23505') throw insertError;
      const { error: updateError } = await client.from('next_proposal_votes')
        .update({ support }).eq('proposal_id', proposalId).eq('user_id', user.id);
      if (updateError) throw updateError;
    }
    return getProposalTotals(proposalId);
  }

  async function removeVote(proposalId) {
    const user = await requireActiveCommunityUser();
    const { error } = await client.from('next_proposal_votes').delete().eq('proposal_id', proposalId).eq('user_id', user.id);
    if (error) throw error;
    return getProposalTotals(proposalId);
  }

  async function getProposalTotals(proposalId) {
    await requireActiveCommunityUser();
    const { data, error } = await client.from('next_proposal_vote_totals')
      .select('proposal_id,vote_count,support_count,oppose_count').eq('proposal_id', proposalId).maybeSingle();
    if (error) throw error;
    const t = data || { vote_count: 0, support_count: 0, oppose_count: 0 };
    return { voteCount: Number(t.vote_count || 0), supportCount: Number(t.support_count || 0), opposeCount: Number(t.oppose_count || 0) };
  }

  async function listProposalComments(proposalId) {
    await requireActiveCommunityUser();
    const { data, error } = await client.from('next_proposal_comments')
      .select('id,proposal_id,message,is_anonymous,created_at,edited_at')
      .eq('proposal_id', proposalId).order('created_at', { ascending: true }).limit(500);
    if (error) throw error;
    // author_id is deliberately not selected: comment authors are displayed as
    // "Anonymous" or "Community member"; identity stays protected by RLS.
    return (data || []).map(c => ({ id: c.id, message: c.message, isAnonymous: !!c.is_anonymous, createdAt: c.created_at, editedAt: c.edited_at }));
  }

  async function addProposalComment(proposalId, message, isAnonymous = false) {
    const user = await requireActiveCommunityUser();
    const clean = String(message || '').trim();
    if (clean.length < 1 || clean.length > 2000) throw new Error('Comment must be between 1 and 2000 characters.');
    const { data, error } = await client.from('next_proposal_comments')
      .insert({ proposal_id: proposalId, author_id: user.id, message: clean, is_anonymous: !!isAnonymous })
      .select('id,proposal_id,message,is_anonymous,created_at,edited_at').single();
    if (error) throw error;
    return { id: data.id, message: data.message, isAnonymous: !!data.is_anonymous, createdAt: data.created_at, editedAt: data.edited_at };
  }

  async function followProposal(proposalId) {
    const user = await requireActiveCommunityUser();
    // ON CONFLICT ... DO NOTHING (ignoreDuplicates) needs only INSERT plus
    // SELECT on the conflict columns — both granted at table level by 0022.
    // A merge-upsert would need UPDATE on next_proposal_follows, which is
    // deliberately NOT granted (follows have no updatable columns), so the
    // previous .upsert() without ignoreDuplicates failed with HTTP 403.
    // Following an already-followed proposal is idempotent and returns true.
    const { error } = await client.from('next_proposal_follows')
      .upsert({ proposal_id: proposalId, user_id: user.id }, { onConflict: 'proposal_id,user_id', ignoreDuplicates: true });
    if (error) throw error;
    return true;
  }

  async function unfollowProposal(proposalId) {
    const user = await requireActiveCommunityUser();
    const { error } = await client.from('next_proposal_follows').delete().eq('proposal_id', proposalId).eq('user_id', user.id);
    if (error) throw error;
    return true;
  }

  async function listFollowedProposals() {
    const user = await requireActiveCommunityUser();
    const { data: follows, error } = await client.from('next_proposal_follows')
      .select('proposal_id,created_at').eq('user_id', user.id).order('created_at', { ascending: false });
    if (error) throw error;
    const ids = (follows || []).map(f => f.proposal_id);
    if (!ids.length) return [];
    const { data, error: pError } = await client.from('next_community_proposals').select(PROPOSAL_COLUMNS).in('id', ids);
    if (pError) throw pError;
    const extras = await enrichProposals(user, data || []);
    return (data || []).map(p => mapProposal(p, extras));
  }

  // ---- v14.33.0: proposal ↔ community-report links (migration 0023) ----
  // Connects Community Voice proposals to existing community reports. Evidence,
  // verification, status history and public updates stay on the report tables
  // and their existing RLS — nothing is duplicated here.
  async function linkReportToProposal(proposalId, reportRef) {
    const user = await requireActiveCommunityUser();
    const code = String(reportRef || '').trim().toUpperCase();
    if (!/^([A-HJ-NP-Z2-9]{8}|NX-[0-9A-Z-]{4,})$/.test(code)) throw new Error('Enter a valid report reference — 8 characters (e.g. 7KQ2M9RT); older NX-… references also work.');
    // RLS filters both lookups to what this user may see.
    const { data: proposal, error: pErr } = await client.from('next_community_proposals').select('id').eq('id', proposalId).maybeSingle();
    if (pErr) throw pErr;
    if (!proposal) throw new Error('Proposal not found, or not visible to your account.');
    const { data: report, error: rErr } = await client.from('community_reports').select('id,reference_code').eq('reference_code', code).maybeSingle();
    if (rErr) throw rErr;
    if (!report) throw new Error('Report not found, or not visible to your account (private-location reports can only be linked by their owner).');
    // Plain INSERT only: a merge-upsert would require UPDATE privileges that
    // are deliberately not granted (rev E lesson). 23505 = already linked.
    const { error } = await client.from('next_proposal_report_links')
      .insert({ proposal_id: proposalId, report_id: report.id, linked_by: user.id });
    if (error) {
      if (error.code === '23505') return { alreadyLinked: true, reportRef: report.reference_code };
      throw error;
    }
    return { alreadyLinked: false, reportRef: report.reference_code };
  }

  async function unlinkReportFromProposal(proposalId, reportId) {
    await requireActiveCommunityUser();
    const { error } = await client.from('next_proposal_report_links')
      .delete().eq('proposal_id', proposalId).eq('report_id', reportId);
    if (error) throw error;
    return true;
  }

  async function listProposalReports(proposalId) {
    const user = await requireActiveCommunityUser();
    // linked_by is selected ONLY to compute the unlink permission client-side;
    // the raw user id is never returned to the UI (privacy, 0022 pattern).
    const { data: links, error } = await client.from('next_proposal_report_links')
      .select('id,report_id,linked_by,created_at').eq('proposal_id', proposalId).order('created_at', { ascending: false });
    if (error) throw error;
    const ids = [...new Set((links || []).map(l => l.report_id))];
    if (!ids.length) return [];
    // community_reports RLS hides restricted reports from non-owners/non-admins.
    const { data: reports, error: rErr } = await client.from('community_reports')
      .select('id,reference_code,title,category,status,verification_status,state,lga,community,location_privacy,created_at')
      .in('id', ids);
    if (rErr) throw rErr;
    const byId = {}; (reports || []).forEach(r => { byId[r.id] = r; });
    const admin = await isNextAdminCached(user);
    return (links || []).filter(l => byId[l.report_id]).map(l => {
      const r = byId[l.report_id];
      return {
        linkId: l.id, reportId: r.id, linkedAt: l.created_at,
        canUnlink: (l.linked_by === user.id || admin) ? true : undefined,
        referenceCode: r.reference_code, title: r.title, category: r.category,
        status: r.status, verificationStatus: r.verification_status,
        area: `${r.community}, ${r.lga}, ${r.state}`,
        locationPrivacy: r.location_privacy, createdAt: r.created_at
      };
    });
  }

  async function isNextAdminCached(user) {
    // role is admin-scoped UX only; RLS remains the real gate.
    const { data } = await client.from('profiles').select('role').eq('id', user.id).maybeSingle();
    return String(data?.role || '').toLowerCase() === 'administrator';
  }

  // Chronological progress feed for a proposal: its own (admin-recorded) status
  // history plus public incident updates on linked reports. Report status
  // history itself is admin-only (0004), so residents see current report
  // status/verification on the linked-report list instead.
  async function listProposalProgress(proposalId) {
    await requireActiveCommunityUser();
    const links = await listProposalReports(proposalId);
    const entries = [];
    const { data: hist, error: hErr } = await client.from('next_proposal_status_history')
      .select('id,old_status,new_status,note,created_at').eq('proposal_id', proposalId).order('created_at', { ascending: false });
    if (hErr) throw hErr;
    (hist || []).forEach(h => entries.push({
      at: h.created_at, kind: 'proposal-status', source: 'Proposal',
      text: `${h.old_status} → ${h.new_status}`, note: h.note || ''
    }));
    const reportIds = links.map(l => l.reportId);
    if (reportIds.length) {
      // public_incident_updates RLS: readable for general-location reports.
      const { data: ups, error: uErr } = await client.from('public_incident_updates')
        .select('id,report_id,update_type,message,created_at').in('report_id', reportIds)
        .order('created_at', { ascending: false }).limit(100);
      if (uErr) throw uErr;
      const refById = {}; links.forEach(l => { refById[l.reportId] = l.referenceCode; });
      (ups || []).forEach(u => entries.push({
        at: u.created_at, kind: 'report-update', source: refById[u.report_id] || 'Linked report',
        text: u.update_type, note: u.message
      }));
    }
    entries.sort((a, b) => new Date(b.at) - new Date(a.at));
    return {
      reports: links.map(l => ({ referenceCode: l.referenceCode, title: l.title, status: l.status, verificationStatus: l.verificationStatus })),
      entries
    };
  }

  // v14.39.0 — Community Voice proposal evidence attachments (forward-only
  // migration 0027, PENDING USER APPLICATION). Mirrors the 0001 report-evidence
  // flow: private bucket + metadata table, short-lived signed URLs only,
  // owner_id never selected/returned to the UI, no public bucket URLs ever.
  const PROPOSAL_EVIDENCE_BUCKET = 'next-proposal-evidence';
  const PROPOSAL_EVIDENCE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  function proposalEvidencePending(err) {
    return !!err && (err.code === '42P01' || (err.message || '').includes('next_proposal_evidence'));
  }

  // Ownership probe that never exposes another member's owner_id: the row is
  // returned only when it belongs to the CURRENT user (the proposal readers
  // deliberately never select owner_id — 0022 anonymity rule stays intact).
  async function amProposalOwner(proposalId) {
    const user = await requireActiveCommunityUser();
    const { data, error } = await client.from('next_community_proposals')
      .select('id').eq('id', proposalId).eq('owner_id', user.id).maybeSingle();
    if (error) throw error;
    return !!data;
  }

  async function listProposalEvidence(proposalId) {
    await requireActiveCommunityUser();
    // owner_id is not selected; storage_path is used only to mint signed URLs
    // and is never returned to the UI.
    const { data, error } = await client.from('next_proposal_evidence')
      .select('id,caption,storage_path,media_type,created_at')
      .eq('proposal_id', proposalId).order('created_at', { ascending: true }).limit(100);
    if (error) {
      if (proposalEvidencePending(error)) throw new Error('Evidence attachments need migration 0027 (pending user application). The rest of this proposal works normally.');
      throw error;
    }
    const items = [];
    for (const item of (data || [])) {
      const { data: signed, error: signError } = await client.storage
        .from(PROPOSAL_EVIDENCE_BUCKET).createSignedUrl(item.storage_path, 300);
      if (!signError && signed?.signedUrl) {
        items.push({ id: item.id, url: signed.signedUrl, caption: item.caption || '', mediaType: item.media_type, createdAt: item.created_at });
      }
    }
    return items;
  }

  async function uploadProposalEvidence(proposalId, files, caption = '') {
    const user = await requireActiveCommunityUser();
    const list = Array.from(files || []).slice(0, 3);
    if (!list.length) throw new Error('Choose at least one image (up to 3).');
    const cleanCaption = String(caption || '').trim().slice(0, 500) || null;
    const uploaded = [];
    try {
      for (const file of list) {
        if (!PROPOSAL_EVIDENCE_TYPES.includes(file.type)) throw new Error('Only JPG, PNG or WebP images are accepted.');
        if (file.size > 5 * 1024 * 1024) throw new Error(`"${file.name}" is larger than 5 MB.`);
        const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' })[file.type];
        const path = `${user.id}/${proposalId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await client.storage.from(PROPOSAL_EVIDENCE_BUCKET)
          .upload(path, file, { contentType: file.type, upsert: false });
        if (uploadError) throw uploadError;
        uploaded.push(path);
        const { error: metadataError } = await client.from('next_proposal_evidence').insert({
          proposal_id: proposalId, owner_id: user.id, storage_path: path,
          media_type: file.type, caption: cleanCaption
        });
        if (metadataError) throw metadataError;
      }
    } catch (error) {
      if (uploaded.length) await client.storage.from(PROPOSAL_EVIDENCE_BUCKET).remove(uploaded);
      if (proposalEvidencePending(error)) throw new Error('Evidence attachments need migration 0027 (pending user application). Nothing was uploaded.');
      throw error;
    }
    return listProposalEvidence(proposalId);
  }

  async function deleteProposalEvidence(evidenceId) {
    await requireActiveCommunityUser();
    // storage_path is fetched only to clean up the private bucket object after
    // the (owner-or-admin enforced) row delete; it is never returned to the UI.
    const { data, error } = await client.from('next_proposal_evidence')
      .select('id,storage_path').eq('id', evidenceId).maybeSingle();
    if (error) {
      if (proposalEvidencePending(error)) throw new Error('Evidence attachments need migration 0027 (pending user application).');
      throw error;
    }
    if (!data) throw new Error('Evidence item not found or not visible to you.');
    const { error: deleteError } = await client.from('next_proposal_evidence').delete().eq('id', evidenceId);
    if (deleteError) throw deleteError;
    await client.storage.from(PROPOSAL_EVIDENCE_BUCKET).remove([data.storage_path]);
    return true;
  }

  // v14.40.0 — Community incidents: reviewed grouping of related reports,
  // incident lifecycle and citizen progress tracking (forward-only migration
  // 0028, PENDING USER APPLICATION). created_by/linked_by/author_id are stored
  // for accountability but never selected into UI payloads (0022 rule).
  const INCIDENT_STATUSES = ['submitted','under_review','confirmed','in_progress','resolved','reopened'];
  const INCIDENT_CATEGORIES = ['Roads','Water','Drainage','Waste','Electricity','Health facility','Education','Public facility','Safety','Other'];
  const INCIDENT_COLUMNS = 'id,reference_code,title,description,category,state,lga,community,status,resolved_at,created_at,updated_at';

  const inRef = ref; // v16.1.0: same generic 8-character reference format

  function incidentPending(err) {
    // Genuine pending-0028 signature only: undefined relation (42P01) or a
    // "does not exist" message. A 42501 permission denial that merely names a
    // next_incident* table must NOT be misreported as "pending" — it is a real
    // error and is preserved as such.
    if (!err) return false;
    if (err.code === '42P01') return true;
    const msg = String(err.message || '');
    return /does not exist/.test(msg) && /next_incident/.test(msg);
  }
  function incidentErr(err, fallback) {
    if (incidentPending(err)) return new Error('Incidents need migration 0028 (pending user application). Report tracking keeps working normally.');
    return err || new Error(fallback);
  }

  function mapIncident(row, extras = {}) {
    return {
      id: row.reference_code, uuid: row.id, referenceCode: row.reference_code,
      title: row.title, description: row.description, category: row.category,
      state: row.state, lga: row.lga, community: row.community,
      area: `${row.community}, ${row.lga}, ${row.state}`,
      status: row.status, resolvedAt: row.resolved_at || null,
      createdAt: row.created_at, updatedAt: row.updated_at,
      reportCount: (extras.reportCounts && extras.reportCounts[row.id]) || 0,
      updateCount: (extras.updateCounts && extras.updateCounts[row.id]) || 0,
      followed: !!(extras.myFollows && extras.myFollows[row.id]),
      source: 'cloud'
    };
  }

  async function listIncidents(filters = {}) {
    await requireActiveCommunityUser();
    let q = client.from('next_incidents').select(INCIDENT_COLUMNS).order('created_at', { ascending: false }).limit(200);
    if (filters.category) q = q.eq('category', filters.category);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.state) q = q.eq('state', filters.state);
    if (filters.q) {
      const needle = String(filters.q).replace(/[%_,]/g, '').trim();
      if (needle) q = q.or(`title.ilike.%${needle}%,description.ilike.%${needle}%,community.ilike.%${needle}%`);
    }
    const { data, error } = await q;
    if (error) throw incidentErr(error, 'Could not load incidents from the NEXT cloud.');
    const ids = (data || []).map(x => x.id);
    const reportCounts = {}, updateCounts = {}, myFollows = {};
    if (ids.length) {
      const user = await currentUser();
      const [linksRes, updRes, folRes] = await Promise.all([
        client.from('next_incident_reports').select('incident_id').in('incident_id', ids).limit(5000),
        client.from('next_incident_updates').select('incident_id').in('incident_id', ids).limit(5000),
        client.from('next_incident_follows').select('incident_id').eq('user_id', user.id).in('incident_id', ids)
      ]);
      for (const r of [linksRes, updRes, folRes]) if (r.error) throw incidentErr(r.error, 'Could not load incident details.');
      for (const row of linksRes.data || []) reportCounts[row.incident_id] = (reportCounts[row.incident_id] || 0) + 1;
      for (const row of updRes.data || []) updateCounts[row.incident_id] = (updateCounts[row.incident_id] || 0) + 1;
      for (const row of folRes.data || []) myFollows[row.incident_id] = true;
    }
    return (data || []).map(row => mapIncident(row, { reportCounts, updateCounts, myFollows }));
  }

  async function getIncident(referenceCode) {
    await requireActiveCommunityUser();
    const code = String(referenceCode || '').trim();
    const { data, error } = await client.from('next_incidents').select(INCIDENT_COLUMNS).eq('reference_code', code).maybeSingle();
    if (error) throw incidentErr(error, 'Could not load this incident.');
    if (!data) throw new Error('Incident not found.');
    const user = await currentUser();
    const [linkRes, updRes, folRes] = await Promise.all([
      client.from('next_incident_reports').select('id').eq('incident_id', data.id).limit(5000),
      client.from('next_incident_updates').select('id').eq('incident_id', data.id).limit(5000),
      client.from('next_incident_follows').select('id').eq('incident_id', data.id).eq('user_id', user.id).maybeSingle()
    ]);
    for (const r of [linkRes, updRes, folRes]) if (r.error) throw incidentErr(r.error, 'Could not load incident details.');
    return mapIncident(data, {
      reportCounts: { [data.id]: (linkRes.data || []).length },
      updateCounts: { [data.id]: (updRes.data || []).length },
      myFollows: { [data.id]: !!folRes.data }
    });
  }

  // Linked reports. community_reports RLS hides restricted (exact/private)
  // reports from non-owners/non-admins, and next_incident_reports RLS requires
  // the same visibility — so this never leaks private reports.
  async function listIncidentReports(incidentId) {
    const user = await requireActiveCommunityUser();
    const { data: links, error } = await client.from('next_incident_reports')
      .select('id,report_id,created_at').eq('incident_id', incidentId).order('created_at', { ascending: true }).limit(500);
    if (error) throw incidentErr(error, 'Could not load linked reports.');
    const ids = [...new Set((links || []).map(l => l.report_id))];
    if (!ids.length) return [];
    const { data: reports, error: rErr } = await client.from('community_reports')
      .select('id,reference_code,title,category,status,verification_status,state,lga,community,location_privacy,created_at')
      .in('id', ids);
    if (rErr) throw rErr;
    const byId = {}; (reports || []).forEach(r => { byId[r.id] = r; });
    const admin = await isNextAdminCached(user);
    return (links || []).filter(l => byId[l.report_id]).map(l => {
      const r = byId[l.report_id];
      return {
        linkId: l.id, reportId: r.id, referenceCode: r.reference_code, title: r.title,
        category: r.category, status: r.status, verificationStatus: r.verification_status,
        area: `${r.community}, ${r.lga}, ${r.state}`, linkedAt: l.created_at,
        canUnlink: admin ? true : undefined
      };
    });
  }

  async function listIncidentUpdates(incidentId) {
    await requireActiveCommunityUser();
    const { data, error } = await client.from('next_incident_updates')
      .select('id,kind,body,created_at').eq('incident_id', incidentId).order('created_at', { ascending: false }).limit(500);
    if (error) throw incidentErr(error, 'Could not load the incident timeline.');
    return (data || []).map(u => ({ id: u.id, kind: u.kind, body: u.body, createdAt: u.created_at }));
  }

  // Admin-only by RLS: incidents are created through a reviewed admin action
  // (e.g. from a similarity cluster), never automatically and never by citizens.
  async function createIncident(details) {
    const user = await requireActiveCommunityUser();
    const title = String(details.title || '').trim();
    const description = String(details.description || '').trim();
    const category = String(details.category || '');
    const state = String(details.state || '').trim();
    const lga = String(details.lga || '').trim();
    const community = String(details.community || '').trim();
    if (title.length < 4 || title.length > 160) throw new Error('Incident title must be between 4 and 160 characters.');
    if (description.length < 20 || description.length > 5000) throw new Error('Incident description must be between 20 and 5000 characters.');
    if (!INCIDENT_CATEGORIES.includes(category)) throw new Error('Choose a valid incident category.');
    if (state.length < 2 || lga.length < 2 || community.length < 2) throw new Error('State, LGA and community are required.');
    const row = {
      reference_code: inRef(), title, description, category, state, lga, community,
      status: 'submitted',   // pinned by the RLS INSERT policy as well
      created_by: user.id
    };
    const { data, error } = await client.from('next_incidents').insert(row).select(INCIDENT_COLUMNS).single();
    if (error) throw incidentErr(error, 'Could not create the incident.');
    // Optional initial grouping (admin-reviewed links; reports are never merged).
    const refs = (details.reportRefs || []).map(x => String(x || '').trim()).filter(Boolean).slice(0, 50);
    const linked = [];
    for (const ref of refs) {
      try { const r = await linkReportToIncident(data.reference_code, ref); linked.push(r.reportRef); }
      catch (e) { if (!incidentPending(e)) throw e; else throw incidentErr(e, 'Could not link reports.'); }
    }
    return { ...mapIncident(data, { reportCounts: { [data.id]: linked.length }, updateCounts: {} }), linkedReports: linked };
  }

  async function linkReportToIncident(incidentRef, reportRef) {
    const user = await requireActiveCommunityUser();
    const inc = String(incidentRef || '').trim(), rep = String(reportRef || '').trim();
    const { data: incident, error: iErr } = await client.from('next_incidents').select('id').eq('reference_code', inc).maybeSingle();
    if (iErr) throw incidentErr(iErr, 'Could not find that incident.');
    if (!incident) throw new Error('Incident not found.');
    const { data: report, error: rErr } = await client.from('community_reports').select('id,reference_code').eq('reference_code', rep).maybeSingle();
    if (rErr) throw rErr;
    if (!report) throw new Error(`No report with reference ${rep} is visible to you.`);
    const { error } = await client.from('next_incident_reports').insert({
      incident_id: incident.id, report_id: report.id, linked_by: user.id
    });
    if (error) {
      if (error.code === '23505') return { alreadyLinked: true, reportRef: report.reference_code };
      throw incidentErr(error, 'Could not link that report to the incident.');
    }
    return { alreadyLinked: false, reportRef: report.reference_code };
  }

  async function unlinkReportFromIncident(incidentId, reportId) {
    await requireActiveCommunityUser();
    const { error } = await client.from('next_incident_reports').delete().eq('incident_id', incidentId).eq('report_id', reportId);
    if (error) throw incidentErr(error, 'Could not unlink that report.');
    return true;
  }

  async function setIncidentStatus(incidentId, status) {
    await requireActiveCommunityUser();
    if (!INCIDENT_STATUSES.includes(status)) throw new Error('Choose a valid incident status.');
    const { data, error } = await client.from('next_incidents')
      .update({ status }).eq('id', incidentId).select(INCIDENT_COLUMNS).single();
    if (error) throw incidentErr(error, 'Could not update the incident status.');
    return mapIncident(data);
  }

  // Admin-published (verified) progress updates; kind is pinned to 'update' by
  // RLS — status_change rows come only from the database trigger.
  async function addIncidentUpdate(incidentId, body) {
    const user = await requireActiveCommunityUser();
    const clean = String(body || '').trim();
    if (clean.length < 5 || clean.length > 2000) throw new Error('Update must be between 5 and 2000 characters.');
    const { data, error } = await client.from('next_incident_updates')
      .insert({ incident_id: incidentId, author_id: user.id, kind: 'update', body: clean })
      .select('id,kind,body,created_at').single();
    if (error) throw incidentErr(error, 'Could not post the incident update.');
    return { id: data.id, kind: data.kind, body: data.body, createdAt: data.created_at };
  }

  async function followIncident(referenceCode) {
    const user = await requireActiveCommunityUser();
    const { data: inc, error: lErr } = await client.from('next_incidents').select('id').eq('reference_code', String(referenceCode || '').trim()).maybeSingle();
    if (lErr) throw incidentErr(lErr, 'Could not find that incident.');
    if (!inc) throw new Error('Incident not found.');
    // INSERT-only by design: migration 0028 grants next_incident_follows
    // SELECT/INSERT/DELETE with NO UPDATE grant/policy, so an upsert's
    // conflict-update path would fail 42501. A repeated follow raises the
    // unique violation 23505 on (incident_id,user_id), which we treat as success.
    const { error } = await client.from('next_incident_follows').insert({ incident_id: inc.id, user_id: user.id });
    if (error) {
      if (error.code === '23505') return true;   // already following this incident
      throw incidentErr(error, 'Could not follow that incident.');
    }
    return true;
  }

  async function unfollowIncident(referenceCode) {
    const user = await requireActiveCommunityUser();
    const { data: inc, error: lErr } = await client.from('next_incidents').select('id').eq('reference_code', String(referenceCode || '').trim()).maybeSingle();
    if (lErr) throw incidentErr(lErr, 'Could not find that incident.');
    if (!inc) throw new Error('Incident not found.');
    const { error } = await client.from('next_incident_follows').delete().eq('incident_id', inc.id).eq('user_id', user.id);
    if (error) throw incidentErr(error, 'Could not unfollow that incident.');
    return true;
  }

  async function listFollowedIncidents() {
    const user = await requireActiveCommunityUser();
    const { data: follows, error } = await client.from('next_incident_follows')
      .select('incident_id,created_at').eq('user_id', user.id).order('created_at', { ascending: false }).limit(500);
    if (error) throw incidentErr(error, 'Could not load your followed incidents.');
    const ids = [...new Set((follows || []).map(f => f.incident_id))];
    if (!ids.length) return [];
    const { data: incidents, error: iErr } = await client.from('next_incidents')
      .select(INCIDENT_COLUMNS).in('id', ids);
    if (iErr) throw incidentErr(iErr, 'Could not load your followed incidents.');
    const byId = {}; (incidents || []).forEach(i => { byId[i.id] = i; });
    return (follows || []).filter(f => byId[f.incident_id]).map(f => ({
      ...mapIncident(byId[f.incident_id]), followedAt: f.created_at
    }));
  }

  // Which incidents is a given report linked to? (citizen progress tracking)
  async function listIncidentsForReport(reportRef) {
    await requireActiveCommunityUser();
    const { data: report, error: rErr } = await client.from('community_reports')
      .select('id,reference_code').eq('reference_code', String(reportRef || '').trim()).maybeSingle();
    if (rErr) throw rErr;
    if (!report) throw new Error('Report not found.');
    const { data: links, error } = await client.from('next_incident_reports')
      .select('incident_id,created_at').eq('report_id', report.id).order('created_at', { ascending: true }).limit(100);
    if (error) throw incidentErr(error, 'Could not load incident links for this report.');
    const ids = [...new Set((links || []).map(l => l.incident_id))];
    if (!ids.length) return [];
    const { data: incidents, error: iErr } = await client.from('next_incidents')
      .select(INCIDENT_COLUMNS).in('id', ids);
    if (iErr) throw incidentErr(iErr, 'Could not load the linked incidents.');
    return (incidents || []).map(i => ({ ...mapIncident(i), linkedAt: (links || []).find(l => l.incident_id === i.id)?.created_at }));
  }

  function subscribeIncidentChanges(onChange) {
    if (!client) return null;
    const channel = client.channel('next-incidents-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_incidents' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_incident_reports' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_incident_updates' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_incident_follows' }, onChange)
      .subscribe();
    return channel;
  }

  async function listProposalStatusHistory(proposalId) {
    await requireActiveCommunityUser();
    const { data, error } = await client.from('next_proposal_status_history')
      .select('id,old_status,new_status,note,created_at')   // actor_id deliberately not selected
      .eq('proposal_id', proposalId).order('created_at', { ascending: true }).limit(200);
    if (error) throw error;
    return data || [];
  }

  async function updateProposalStatus(proposalId, status) {
    // Authorisation is enforced by RLS (NEXT administrators only). The profile
    // check below is UX only and is never a security boundary.
    const user = await currentUser();
    if (!user) throw new Error('Sign in to update a proposal status.');
    if (!PROPOSAL_STATUSES.includes(status)) throw new Error('Choose a valid proposal status.');
    const { data: profile, error: pError } = await client.from('profiles').select('role,role_status').eq('id', user.id).maybeSingle();
    if (pError) throw pError;
    if (!profile || String(profile.role).toLowerCase() !== 'administrator' || profile.role_status !== 'active') {
      throw new Error('Only an active NEXT administrator can change a proposal status.');
    }
    const { data, error } = await client.from('next_community_proposals')
      .update({ status }).eq('id', proposalId).select(PROPOSAL_COLUMNS).single();
    if (error) throw error;
    // The status-history trigger records this change with the real actor id.
    return mapProposal(data, {});
  }

  function subscribeProposalChanges(onChange) {
    if (!client) return null;
    const channel = client.channel('next-voice-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_community_proposals' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_proposal_votes' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_proposal_comments' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_proposal_follows' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_proposal_status_history' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_proposal_report_links' }, onChange)
      .subscribe();
    return channel;
  }

  // ---- v14.37.0: public project tracking (migration 0026) ----
  const pjRef = ref; // v16.1.0: same generic 8-character reference format
  const PROJECT_STATUSES = ['announced','in_progress','delayed','completed','suspended','cancelled'];
  const PROJECT_CATEGORIES = ['Roads','Water','Drainage','Electricity','Waste','Health facility','Education','Public facility','Safety','Other'];
  const PROJECT_COLUMNS = 'id,reference_code,owner_id,title,description,category,state,lga,community,status,progress_percent,source_note,is_anonymous,created_at,updated_at';

  function mapProject(p, extras = {}) {
    return {
      id: p.reference_code, uuid: p.id, referenceCode: p.reference_code, ownerId: p.owner_id,
      title: p.title, description: p.description, category: p.category,
      state: p.state, lga: p.lga, community: p.community,
      area: `${p.community}, ${p.lga}, ${p.state}`,
      status: p.status, progress: Number(p.progress_percent || 0),
      sourceNote: p.source_note || '', isAnonymous: !!p.is_anonymous,
      createdAt: p.created_at, updatedAt: p.updated_at,
      updateCount: (extras.updateCounts && extras.updateCounts[p.id]) || 0,
      source: 'cloud'
    };
  }

  async function listProjects(filters = {}) {
    await requireActiveCommunityUser();
    let q = client.from('next_public_projects').select(PROJECT_COLUMNS).order('created_at', { ascending: false }).limit(200);
    if (filters.category) q = q.eq('category', filters.category);
    if (filters.status) q = q.eq('status', filters.status);
    if (filters.state) q = q.eq('state', filters.state);
    if (filters.q) {
      const needle = String(filters.q).replace(/[%_,]/g, '').trim();
      if (needle) q = q.or(`title.ilike.%${needle}%,description.ilike.%${needle}%,community.ilike.%${needle}%`);
    }
    const { data, error } = await q;
    if (error) throw error;
    const ids = (data || []).map(p => p.id);
    const updateCounts = {};
    if (ids.length) {
      const { data: upd, error: uErr } = await client.from('next_project_updates').select('project_id').in('project_id', ids).limit(5000);
      if (uErr) throw uErr;
      for (const row of upd || []) updateCounts[row.project_id] = (updateCounts[row.project_id] || 0) + 1;
    }
    return (data || []).map(p => mapProject(p, { updateCounts }));
  }

  async function getProject(referenceCode) {
    await requireActiveCommunityUser();
    const code = String(referenceCode || '').trim();
    const { data, error } = await client.from('next_public_projects').select(PROJECT_COLUMNS).eq('reference_code', code).maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('Project not found.');
    const { data: upd, error: uErr } = await client.from('next_project_updates').select('project_id').eq('project_id', data.id).limit(5000);
    if (uErr) throw uErr;
    return mapProject(data, { updateCounts: { [data.id]: (upd || []).length } });
  }

  async function createProject(details) {
    const user = await requireActiveCommunityUser();
    const title = String(details.title || '').trim();
    const description = String(details.description || '').trim();
    const category = String(details.category || '');
    const state = String(details.state || '').trim();
    const lga = String(details.lga || '').trim();
    const community = String(details.community || '').trim();
    const sourceNote = String(details.sourceNote || '').trim();
    if (title.length < 4 || title.length > 160) throw new Error('Project title must be between 4 and 160 characters.');
    if (description.length < 20 || description.length > 5000) throw new Error('Project description must be between 20 and 5000 characters.');
    if (!PROJECT_CATEGORIES.includes(category)) throw new Error('Choose a valid project category.');
    if (state.length < 2 || lga.length < 2 || community.length < 2) throw new Error('State, LGA and community are required.');
    if (sourceNote && (sourceNote.length < 4 || sourceNote.length > 500)) throw new Error('Source note must be between 4 and 500 characters.');
    let progress = Number(details.progress || 0);
    if (!Number.isFinite(progress)) progress = 0;
    progress = Math.max(0, Math.min(100, Math.round(progress)));
    const row = {
      reference_code: pjRef(), owner_id: user.id, title, description, category,
      state, lga, community,
      status: 'announced',   // pinned by the RLS INSERT policy as well — clients never send a decided status
      progress_percent: progress,
      source_note: sourceNote || null,
      is_anonymous: !!details.isAnonymous
    };
    const { data, error } = await client.from('next_public_projects').insert(row).select(PROJECT_COLUMNS).single();
    if (error) throw error;
    return mapProject(data, {});
  }

  async function updateProject(projectId, patch) {
    await requireActiveCommunityUser();
    if (patch && patch.status !== undefined) throw new Error('Project status can only be changed by a NEXT administrator.');
    const allowed = {};
    // `status` is deliberately NOT in this list: the owner RLS policy pins it;
    // only NEXT admins change status, via setProjectStatus.
    for (const key of ['title','description','category','state','lga','community','progress_percent','source_note','is_anonymous']) {
      if (patch[key] !== undefined) allowed[key] = patch[key];
    }
    if (!Object.keys(allowed).length) throw new Error('Nothing to update.');
    if (allowed.title !== undefined) {
      allowed.title = String(allowed.title).trim();
      if (allowed.title.length < 4 || allowed.title.length > 160) throw new Error('Project title must be between 4 and 160 characters.');
    }
    if (allowed.description !== undefined) {
      allowed.description = String(allowed.description).trim();
      if (allowed.description.length < 20 || allowed.description.length > 5000) throw new Error('Project description must be between 20 and 5000 characters.');
    }
    if (allowed.category !== undefined && !PROJECT_CATEGORIES.includes(allowed.category)) throw new Error('Choose a valid project category.');
    if (allowed.progress_percent !== undefined) {
      const p = Number(allowed.progress_percent);
      if (!Number.isFinite(p)) throw new Error('Progress must be a number between 0 and 100.');
      allowed.progress_percent = Math.max(0, Math.min(100, Math.round(p)));
    }
    if (allowed.source_note !== undefined) {
      allowed.source_note = String(allowed.source_note).trim() || null;
      if (allowed.source_note && (allowed.source_note.length < 4 || allowed.source_note.length > 500)) throw new Error('Source note must be between 4 and 500 characters.');
    }
    const { data, error } = await client.from('next_public_projects').update(allowed).eq('id', projectId).select(PROJECT_COLUMNS).single();
    if (error) throw error;
    return mapProject(data, {});
  }

  async function setProjectStatus(projectId, status) {
    await requireActiveCommunityUser();
    if (!PROJECT_STATUSES.includes(status)) throw new Error('Choose a valid project status.');
    // RLS: only NEXT admins may change status; the trigger appends a
    // status_change row to next_project_updates.
    const { data, error } = await client.from('next_public_projects').update({ status }).eq('id', projectId).select(PROJECT_COLUMNS).single();
    if (error) throw error;
    return mapProject(data, {});
  }

  async function addProjectUpdate(projectId, body) {
    const user = await requireActiveCommunityUser();
    const clean = String(body || '').trim();
    if (clean.length < 10 || clean.length > 2000) throw new Error('Update must be between 10 and 2000 characters.');
    // kind is pinned to 'update' by the RLS INSERT policy; status_change rows
    // are written only by the security-definer trigger.
    const { data, error } = await client.from('next_project_updates')
      .insert({ project_id: projectId, author_id: user.id, kind: 'update', body: clean })
      .select('id,project_id,kind,body,created_at').single();
    if (error) throw error;
    // author_id is deliberately not returned: update authors are displayed as
    // "Community member"; identity stays protected by RLS.
    return { id: data.id, kind: data.kind, body: data.body, createdAt: data.created_at };
  }

  async function listProjectUpdates(projectId) {
    await requireActiveCommunityUser();
    const { data, error } = await client.from('next_project_updates')
      .select('id,kind,body,created_at')
      .eq('project_id', projectId).order('created_at', { ascending: true }).limit(500);
    if (error) throw error;
    return (data || []).map(u => ({ id: u.id, kind: u.kind, body: u.body, createdAt: u.created_at }));
  }

  async function deleteProject(projectId) {
    await requireActiveCommunityUser();
    const { error } = await client.from('next_public_projects').delete().eq('id', projectId);
    if (error) throw error;
    return true;
  }

  function subscribeProjectChanges(onChange) {
    if (!client) return null;
    const channel = client.channel('next-projects-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_public_projects' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'next_project_updates' }, onChange)
      .subscribe();
    return channel;
  }

  window.NEXTCloud = { enabled: !!client, loadMyServiceRequests, saveMyServiceRequests, listFollowedActivity, loadNotificationState, saveNotificationState, getMyPharmacy, registerPharmacy, listApprovedMedicineListings, addCloudMedicineListing, updateCloudMedicineStatus, listReports, listFollowedReports, followReport, unfollowReport, submitReport, refreshProfile, saveProfile, currentUser, submitCommunityFeedback, listPublicUpdates, recordModeration, publishIncidentUpdate, listStatusHistory, listInvestigationEntries, addInvestigationEntry, updateReportStatus, addVerificationRecord, listVerificationRecords, addFieldResponse, listFieldResponses, listCommunityHub, createCommunityPost, deleteCommunityPost, requestCommunityGroup, leaveCommunityGroup, setCommunityRsvp, createCommunityEvent, subscribeCommunityChanges, saveMyLearningRecord, listMyLearningRecords, saveMyLearningWorkspace, loadMyWorkspace, saveMyWorkspace, previewEcosystemMigration, importLocalEcosystemRecords, listCloudEcosystemRecords, readCloudEcosystemWorkspace, subscribeEcosystemRecordChanges, saveCloudEcosystemRecord, deleteCloudEcosystemRecord, syncEcosystemWorkspace, syncServiceEcosystemWorkspace, listPublicServiceDirectory, publishVerifiedServiceProviders, reconcilePublicServiceDirectory, createServiceReferral, updateServiceReferralStatus, listServiceReferrals, sendProviderReferralNotification, listMyProviderNotifications, markProviderNotificationRead, submitProviderReferralResponse, listMyProviderReferralResponses, listProviderReferralResponsesForAdmin };
  // v14.32.0 Community Voice methods (additive; all existing exports unchanged).
  Object.assign(window.NEXTCloud, {
    listProposals, getProposal, createProposal, updateProposal,
    voteProposal, removeVote, getProposalTotals,
    listProposalComments, addProposalComment,
    followProposal, unfollowProposal, listFollowedProposals,
    listProposalStatusHistory, updateProposalStatus, subscribeProposalChanges,
    linkReportToProposal, unlinkReportFromProposal, listProposalReports, listProposalProgress,
    // v14.39.0 proposal evidence attachments (migration 0027, additive; all existing exports unchanged).
    amProposalOwner, listProposalEvidence, uploadProposalEvidence, deleteProposalEvidence
  });

  Object.assign(window.NEXTCloud, { listFeedExtras, uploadPostMedia, togglePostReaction, addPostComment, editPostComment });

  // v14.37.0 public project tracking methods (additive; all existing exports unchanged).
  Object.assign(window.NEXTCloud, {
    listProjects, getProject, createProject, updateProject, setProjectStatus,
    addProjectUpdate, listProjectUpdates, deleteProject, subscribeProjectChanges
  });

  // v14.40.0 community incidents methods (additive; all existing exports unchanged).
  // ---- v15.0.0: health access requests (SENSITIVE, owner/admin) + learning lesson library ----
  const HEALTH_REQUEST_COLUMNS = 'id,reference_code,service_category,facility_key,lga,urgency,status,created_at,updated_at';
  const HEALTH_STATUSES = ['submitted','acknowledged','in_progress','resolved','cancelled'];
  const hrRef = ref; // v16.1.0: same generic 8-character reference format

  function v15Pending(err) {
    // Genuine pending-0029 signature only: 42P01 or a "does not exist" message
    // naming a 0029 table. Other errors (e.g. 42501) are preserved as real errors.
    if (!err) return false;
    if (err.code === '42P01') return true;
    const msg = String(err.message || '');
    return /does not exist/.test(msg) && /(next_health_requests|next_health_request_history|next_learning_lessons)/.test(msg);
  }
  function v15Err(err, fallback) {
    if (v15Pending(err)) return new Error('Health access requests and the lesson library need migration 0029 (pending user application). Local features keep working normally.');
    return err || new Error(fallback);
  }
  async function isNextAdmin() {
    const user = await currentUser();
    if (!user) return false;
    const { data: profile, error } = await client.from('profiles').select('role,role_status').eq('id', user.id).maybeSingle();
    if (error) throw error;
    return !!(profile && String(profile.role).toLowerCase() === 'administrator' && profile.role_status === 'active');
  }
  const mapHealthRequest = (row) => ({
    id: row.reference_code, uuid: row.id, referenceCode: row.reference_code,
    serviceCategory: row.service_category, facilityKey: row.facility_key || '',
    lga: row.lga, urgency: row.urgency, status: row.status,
    details: row.details || '', createdAt: row.created_at, updatedAt: row.updated_at
  });

  async function listMyHealthRequests() {
    const user = await requireActiveCommunityUser();
    const { data, error } = await client.from('next_health_requests')
      .select(HEALTH_REQUEST_COLUMNS + ',details').eq('requester_id', user.id).order('created_at', { ascending: false }).limit(200);
    if (error) throw v15Err(error, 'Could not load your health access requests.');
    return (data || []).map(mapHealthRequest);
  }
  async function createHealthRequest(details) {
    const user = await requireActiveCommunityUser();
    const serviceCategory = String(details.serviceCategory || '');
    const lga = String(details.lga || '').trim();
    const urgency = ['routine','urgent'].includes(details.urgency) ? details.urgency : 'routine';
    const body = String(details.details || '').trim();
    const facilityKey = String(details.facilityKey || '').trim().slice(0, 160);
    if (!['Medicine access','Facility referral','Transport to care','Emergency escalation','Other'].includes(serviceCategory)) throw new Error('Choose a valid service category.');
    if (lga.length < 2) throw new Error('Your LGA is required so responders know the area.');
    if (body.length < 10 || body.length > 1000) throw new Error('Describe the request in 10–1000 characters.');
    const { data, error } = await client.from('next_health_requests').insert({
      reference_code: hrRef(), requester_id: user.id, service_category: serviceCategory,
      facility_key: facilityKey || null, lga, urgency, details: body,
      status: 'submitted'   // pinned by the RLS INSERT policy as well
    }).select(HEALTH_REQUEST_COLUMNS + ',details').single();
    if (error) throw v15Err(error, 'Could not submit your health access request.');
    return mapHealthRequest(data);
  }
  async function updateMyHealthRequest(referenceCode, patch) {
    // RLS: only while the request is still 'submitted' (or moving to 'cancelled').
    const user = await requireActiveCommunityUser();
    const clean = {};
    if (patch.details !== undefined) { const b = String(patch.details || '').trim(); if (b.length < 10 || b.length > 1000) throw new Error('Describe the request in 10–1000 characters.'); clean.details = b; }
    if (patch.urgency !== undefined) { if (!['routine','urgent'].includes(patch.urgency)) throw new Error('Choose a valid urgency.'); clean.urgency = patch.urgency; }
    if (patch.lga !== undefined) { const l = String(patch.lga || '').trim(); if (l.length < 2) throw new Error('LGA is required.'); clean.lga = l; }
    if (patch.serviceCategory !== undefined) clean.service_category = patch.serviceCategory;
    if (patch.facilityKey !== undefined) clean.facility_key = String(patch.facilityKey || '').trim().slice(0,160) || null;
    if (patch.status !== undefined) { if (!['submitted','cancelled'].includes(patch.status)) throw new Error('You can only cancel your own pending request.'); clean.status = patch.status; }
    if (!Object.keys(clean).length) throw new Error('Nothing to update.');
    const { data, error } = await client.from('next_health_requests')
      .update(clean).eq('reference_code', String(referenceCode || '').trim()).eq('requester_id', user.id)
      .select(HEALTH_REQUEST_COLUMNS + ',details').single();
    if (error) throw v15Err(error, 'Could not update your health access request.');
    return mapHealthRequest(data);
  }
  async function listHealthRequestHistory(referenceCode) {
    const user = await requireActiveCommunityUser();
    const { data: req, error: rErr } = await client.from('next_health_requests').select('id').eq('reference_code', String(referenceCode || '').trim()).maybeSingle();
    if (rErr) throw v15Err(rErr, 'Could not find that request.');
    if (!req) throw new Error('Request not found.');
    const { data, error } = await client.from('next_health_request_history')
      .select('old_status,new_status,note,created_at').eq('request_id', req.id).order('created_at', { ascending: true }).limit(200);
    if (error) throw v15Err(error, 'Could not load the request history.');
    return (data || []).map(h => ({ oldStatus: h.old_status, newStatus: h.new_status, note: h.note, createdAt: h.created_at }));
  }
  async function adminListHealthRequests() {
    if (!(await isNextAdmin())) throw new Error('Only an active NEXT administrator can review health access requests.');
    const { data, error } = await client.from('next_health_requests')
      .select(HEALTH_REQUEST_COLUMNS + ',details').order('created_at', { ascending: false }).limit(300);
    if (error) throw v15Err(error, 'Could not load health access requests.');
    return (data || []).map(mapHealthRequest);
  }
  async function setHealthRequestStatus(referenceCode, status) {
    // Authorisation is enforced by RLS (NEXT administrators only); the profile
    // check below is UX only and never a security boundary.
    if (!(await isNextAdmin())) throw new Error('Only an active NEXT administrator can change a health request status.');
    if (!HEALTH_STATUSES.includes(status)) throw new Error('Choose a valid request status.');
    const { data, error } = await client.from('next_health_requests')
      .update({ status }).eq('reference_code', String(referenceCode || '').trim()).select(HEALTH_REQUEST_COLUMNS).single();
    if (error) throw v15Err(error, 'Could not update the request status.');
    // The status-history trigger records this change with the real actor id.
    return mapHealthRequest(data);
  }

  const LESSON_COLUMNS = 'id,slug,title,category,summary,steps,difficulty,is_published,published_at,created_at,updated_at';
  const mapLesson = (row) => ({
    id: row.slug, slug: row.slug, title: row.title, category: row.category, summary: row.summary,
    steps: Array.isArray(row.steps) ? row.steps : [], difficulty: row.difficulty,
    published: !!row.is_published, publishedAt: row.published_at, createdAt: row.created_at, updatedAt: row.updated_at
  });
  async function listLearningLessons(filters = {}) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    let q = client.from('next_learning_lessons').select(LESSON_COLUMNS)
      .eq('is_published', true).order('created_at', { ascending: false }).limit(200);
    const category = String(filters.category || '').trim();
    if (category) q = q.eq('category', category);
    const { data, error } = await q;
    if (error) throw v15Err(error, 'Could not load the lesson library.');
    return (data || []).map(mapLesson);
  }
  async function getLearningLesson(slug) {
    if (!client) throw new Error('NEXT cloud backend is not configured.');
    const { data, error } = await client.from('next_learning_lessons').select(LESSON_COLUMNS)
      .eq('slug', String(slug || '').trim()).eq('is_published', true).maybeSingle();
    if (error) throw v15Err(error, 'Could not load that lesson.');
    if (!data) return null;
    return mapLesson(data);
  }
  async function markLessonProgress(slug, completed) {
    // Progress is stored in the owner-scoped learning_records table (0014).
    return saveMyLearningRecord('tutorial_progress', 'lesson:' + String(slug || '').slice(0, 100), { completed: !!completed, at: new Date().toISOString() });
  }
  async function adminListLessons() {
    if (!(await isNextAdmin())) throw new Error('Only an active NEXT administrator can manage lessons.');
    const { data, error } = await client.from('next_learning_lessons').select(LESSON_COLUMNS)
      .order('created_at', { ascending: false }).limit(300);
    if (error) throw v15Err(error, 'Could not load lessons for management.');
    return (data || []).map(mapLesson);
  }
  async function createLearningLesson(details) {
    if (!(await isNextAdmin())) throw new Error('Only an active NEXT administrator can create lessons.');
    const slug = String(details.slug || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
    const title = String(details.title || '').trim();
    const category = String(details.category || '');
    const summary = String(details.summary || '').trim();
    const steps = Array.isArray(details.steps) ? details.steps.filter(s => s && s.title).map(s => ({ title: String(s.title).slice(0, 120), body: String(s.body || '').slice(0, 2000) })) : [];
    if (slug.length < 3) throw new Error('Lesson slug needs at least 3 letters, numbers or dashes.');
    if (title.length < 4 || title.length > 160) throw new Error('Lesson title must be 4–160 characters.');
    if (!['Community reporting','Civic participation','Health access','Digital skills','Safety','Other'].includes(category)) throw new Error('Choose a valid lesson category.');
    if (summary.length < 10 || summary.length > 400) throw new Error('Lesson summary must be 10–400 characters.');
    if (!steps.length) throw new Error('Add at least one lesson step.');
    const { data, error } = await client.from('next_learning_lessons').insert({
      slug, title, category, summary, steps,
      difficulty: ['beginner','intermediate','advanced'].includes(details.difficulty) ? details.difficulty : 'beginner',
      is_published: false
    }).select(LESSON_COLUMNS).single();
    if (error) {
      if (error.code === '23505') throw new Error('A lesson with that slug already exists.');
      throw v15Err(error, 'Could not create the lesson.');
    }
    return mapLesson(data);
  }
  async function publishLearningLesson(slug, publish) {
    if (!(await isNextAdmin())) throw new Error('Only an active NEXT administrator can publish lessons.');
    const user = await currentUser();
    const { data, error } = await client.from('next_learning_lessons')
      .update({ is_published: !!publish, published_by: user.id, published_at: publish ? new Date().toISOString() : null })
      .eq('slug', String(slug || '').trim()).select(LESSON_COLUMNS).single();
    if (error) throw v15Err(error, 'Could not update the lesson publication state.');
    return mapLesson(data);
  }

  Object.assign(window.NEXTCloud, {
    listIncidents, getIncident, listIncidentReports, listIncidentUpdates,
    createIncident, linkReportToIncident, unlinkReportFromIncident,
    setIncidentStatus, addIncidentUpdate,
    followIncident, unfollowIncident, listFollowedIncidents, listIncidentsForReport,
    subscribeIncidentChanges,
    // v15.0.0 — health access requests + learning lesson library (migration 0029, pending)
    listMyHealthRequests, createHealthRequest, updateMyHealthRequest, listHealthRequestHistory,
    adminListHealthRequests, setHealthRequestStatus,
    listLearningLessons, getLearningLesson, markLessonProgress,
    adminListLessons, createLearningLesson, publishLearningLesson
  });
  if (statusEl) statusEl.textContent = client ? 'CLOUD READY' : 'LOCAL DEMO';
  window.addEventListener('next-auth-changed', () => {
    // Refresh on both sign-in and sign-out so stale account data is not left on screen.
    window.dispatchEvent(new CustomEvent('next-cloud-refresh'));
  });
})();
