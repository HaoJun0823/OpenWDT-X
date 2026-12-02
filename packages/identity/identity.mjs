
import { randomUUID } from 'node:crypto';

export class IdentityError extends Error {
  constructor(code, message) { super(message); this.code=code; }
}
export const providerKinds = Object.freeze(['guest','bridge','native']);
export function createLocalGuest() {
  return {schemaVersion:1,id:randomUUID(),provider:'guest',scope:'local-installation',createdAt:new Date().toISOString()};
}
export function validateLocalGuest(account) {
  if(account?.schemaVersion!==1 || account.provider!=='guest' ||
     account.scope!=='local-installation' ||
     !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(account.id??'') ||
     !Number.isFinite(Date.parse(account.createdAt))) {
    throw new IdentityError('INVALID_ARGUMENT','Invalid local guest profile');
  }
  return structuredClone(account);
}

// Future external providers implement verify(credential, context) -> verified
// provider subject. Only server-side, configured providers may be registered.
// This interface is NOT an authentication system or an account-linking API.
export class IdentityProviders {
  #providers=new Map();
  register(providerId, kind, verifier) {
    if(!/^[a-z][a-z0-9-]{0,63}$/.test(providerId)||providerKinds.includes(providerId)||!['bridge','native'].includes(kind)||
       typeof verifier?.verify!=='function'||this.#providers.has(providerId)) {
      throw new IdentityError('INVALID_ARGUMENT','Invalid identity provider');
    }
    this.#providers.set(providerId,{kind,verifier});
  }
  capabilities() {
    return [{id:'guest',kind:'guest',enabled:true,scope:'local-installation'},
      {id:'bridge',kind:'bridge',enabled:false},
      {id:'native',kind:'native',enabled:false},
      ...Array.from(this.#providers,([id,p])=>({id,kind:p.kind,enabled:true}))];
  }
  async verify(providerId, credential, context) {
    const provider=this.#providers.get(providerId);
    if(!provider)throw new IdentityError('PROVIDER_DISABLED','Identity provider unavailable');
    const claims=await provider.verifier.verify(credential,context);
    if(typeof claims?.subject!=='string'||!claims.subject.length||claims.subject.length>512)
      throw new IdentityError('FORBIDDEN','Provider did not return a valid subject');
    // Do not accept client-supplied account IDs, roles or campaign membership.
    return {providerId,subject:claims.subject};
  }
}
