// 서버 API 부르기. 실패하면 서버가 준 문장(error)을 담은 Error 를 던진다(err.status, err.data 포함).
export async function api(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method, cache: 'no-store',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new Error('서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 시도해주세요.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || '요청을 처리하지 못했어요. 다시 시도해주세요.'), { status: res.status, data });
  return data;
}
