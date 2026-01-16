import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function GET() {
  try {
    const supabase = getSupabaseServerClient();

    // Récupérer tous les postes actifs
    const { data: positions, error } = await supabase
      .from('positions')
      .select('id, name, code, level, parent_code, status')
      .eq('status', 'active')
      .order('level', { ascending: true })
      .order('code', { ascending: true });

    if (error) {
      console.error('Error fetching positions:', error);
      return NextResponse.json(
        { error: 'Failed to fetch positions' },
        { status: 500 }
      );
    }

    return NextResponse.json({ positions: positions || [] });
  } catch (error: any) {
    console.error('Error in GET /api/positions:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
