import { useQuery, type UseQueryOptions } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { queryKeys } from '@/lib/queryClient';
import type { Profile } from '@/types/domain';

/**
 * Profil user yang sedang login. Profil dibuat oleh trigger auth, bukan dari client.
 * Dipakai untuk menentukan apakah onboarding sudah lengkap (nama terisi).
 */
export function useProfil(
  userId: string | null | undefined,
  options?: Omit<UseQueryOptions<Profile | null, Error>, 'queryKey' | 'queryFn'>,
) {
  return useQuery<Profile | null, Error>({
    ...options,
    queryKey: queryKeys.profil(userId ?? null),
    enabled: Boolean(supabase && userId) && (options?.enabled ?? true),
    queryFn: async () => {
      if (!supabase || !userId) return null;
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) {
        throw new Error('Profil tidak dapat dimuat. Periksa koneksi lalu coba lagi.');
      }
      return (data as Profile | null) ?? null;
    },
  });
}

export function profilLengkap(profile: Profile | null | undefined): boolean {
  return Boolean(profile?.nama && profile.nama.trim().length > 0);
}
