import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/src/infra/providers/http', () => ({ providerFetch: vi.fn() }));

import { providerFetch } from '@/src/infra/providers/http';
import { findReference } from '@/src/infra/track-reference';

const beatportPage = (tracks: unknown[]) => {
  const data = { props: { pageProps: { dehydratedState: { queries: [{ state: { data: { data: tracks } } }] } } } };
  return new Response(`<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify(data)}</script></html>`);
};
const losingIt = {
  track_name: 'Losing It',
  mix_name: 'Extended',
  length: 400509,
  artists: [{ artist_name: 'FISHER (OZ)', artist_type_name: 'Artist' }],
};
const deezer = () =>
  Response.json({ data: [{ title: 'Losing It (Radio Edit)', title_short: 'Losing It', title_version: '(Radio Edit)', duration: 163, artist: { name: 'Fisher' } }] });

beforeEach(() => {
  vi.mocked(providerFetch).mockReset();
});

it('usa o Beatport e nem consulta o Deezer', async () => {
  vi.mocked(providerFetch).mockResolvedValueOnce(beatportPage([losingIt]));
  expect(await findReference('fisher losing it')).toEqual({
    reference: { title: 'Losing It', artists: ['FISHER'], version: 'Extended', durationMs: 400509 },
    source: 'beatport',
    beatportDown: false,
  });
  expect(providerFetch).toHaveBeenCalledTimes(1);
});

it('cai no Deezer quando o Beatport bloqueia, e avisa', async () => {
  vi.mocked(providerFetch).mockResolvedValueOnce(new Response('Just a moment...', { status: 403 })).mockResolvedValueOnce(deezer());
  expect(await findReference('fisher losing it')).toMatchObject({
    reference: { title: 'Losing It', artists: ['Fisher'], version: 'Radio Edit', durationMs: 163000 },
    source: 'deezer',
    beatportDown: true,
  });
});

it('cai no Deezer quando o Beatport não conhece a faixa', async () => {
  vi.mocked(providerFetch).mockResolvedValueOnce(beatportPage([])).mockResolvedValueOnce(deezer());
  expect(await findReference('fisher losing it')).toMatchObject({ source: 'deezer', beatportDown: false });
});

it('segue sem referência quando os dois falham', async () => {
  vi.mocked(providerFetch).mockRejectedValue(new Error('offline'));
  expect(await findReference('fisher losing it')).toEqual({ reference: null, beatportDown: true });
});
