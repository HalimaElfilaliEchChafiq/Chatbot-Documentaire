import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import bcrypt from 'bcryptjs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      fullName,
      email,
      password,
      positionCode,
      isNewPosition,
      newPositionName,
    } = body;

    // Validation
    if (!fullName || !email || !password || !positionCode) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    if (isNewPosition && !newPositionName) {
      return NextResponse.json(
        { error: 'New position name is required when creating a new position' },
        { status: 400 }
      );
    }

    const supabase = getSupabaseServerClient();

    // Vérifier si l'email existe déjà
    const { data: existingUser } = await supabase
      .from('profiles')
      .select('id')
      .eq('email', email)
      .single();

    if (existingUser) {
      return NextResponse.json(
        { error: 'Email already registered' },
        { status: 409 }
      );
    }

    // Hasher le mot de passe
    const passwordHash = await bcrypt.hash(password, 10);

    // Appeler la fonction SQL pour créer l'inscription en attente
    const { data: result, error: createError } = await supabase.rpc(
      'create_pending_registration',
      {
        p_full_name: fullName,
        p_email: email,
        p_password_hash: passwordHash,
        p_position_code: positionCode,
        p_is_new_position: isNewPosition || false,
        p_new_position_name: newPositionName || null,
      }
    );

    if (createError) {
      console.error('Error creating registration:', createError);
      return NextResponse.json(
        { error: createError.message || 'Failed to create registration' },
        { status: 500 }
      );
    }

    const registrationId = result;

    // Récupérer les informations de validation
    const { data: registration, error: fetchError } = await supabase
      .from('pending_registrations')
      .select('required_validators')
      .eq('id', registrationId)
      .single();

    if (fetchError) {
      console.error('Error fetching registration:', fetchError);
      return NextResponse.json(
        { error: 'Registration created but failed to fetch details' },
        { status: 500 }
      );
    }

    // Récupérer les noms des validateurs
    const validatorIds = registration.required_validators as string[];
    const { data: validators } = await supabase
      .from('profiles')
      .select('full_name, path')
      .in('id', validatorIds);

    const validatorNames = validators?.map((v) => `${v.full_name} (${v.path})`) || [];

    return NextResponse.json({
      success: true,
      registrationId,
      validators: validatorNames,
      message: 'Registration request submitted successfully',
    });
  } catch (error: any) {
    console.error('Error in POST /api/auth/register:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
