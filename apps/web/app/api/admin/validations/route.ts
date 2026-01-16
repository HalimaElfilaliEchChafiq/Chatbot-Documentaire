import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { requestId, decision, comment } = body;

    if (!requestId || !decision || !['approve', 'reject'].includes(decision)) {
      return NextResponse.json(
        { error: 'Invalid request parameters' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    // Récupérer l'utilisateur actuel
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Appeler la fonction SQL pour traiter la validation
    const { data, error: processError } = await supabase.rpc(
      'process_validation_request',
      {
        p_request_id: requestId,
        p_validator_user_id: user.id,
        p_decision: decision,
        p_comment: comment || null,
      }
    );

    if (processError) {
      console.error('Error processing validation:', processError);
      return NextResponse.json(
        { error: processError.message || 'Failed to process validation' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: decision === 'approve' ? 'Request approved' : 'Request rejected',
    });
  } catch (error: any) {
    console.error('Error in POST /api/admin/validations:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
