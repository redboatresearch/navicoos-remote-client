import { createHash } from "node:crypto";

export function getMD5Hash(str: string): string {
  return createHash("md5").update(str, "utf8").digest("hex");
}

export function getSHA256Hash(str: string): string {
  return createHash("sha256").update(str, "utf8").digest("hex");
}

export type AuthType = "Digest" | "Basic";

export type AuthOptions = {
  type: AuthType;
  realm?: string;
  nonce?: string;
  algorithm?: "MD5" | "SHA-256";
};

const WWW_AUTH_REGEX = new RegExp(
  '([a-zA-Z]+)\\s*=\\s*"?((?<=").*?(?=")|.*?(?=\\s*,?\\s*[a-zA-Z]+\\s*=)|.+[^\\s])',
  "g",
);

/** Parse a WWW-Authenticate value. The caller picks Digest over Basic first. */
export function parseAuthChallenge(authHeader: string): AuthOptions {
  const opts: AuthOptions = {
    type: authHeader.split(" ")[0] as AuthType,
    algorithm: "MD5",
  };

  let match = WWW_AUTH_REGEX.exec(authHeader);
  while (match != null) {
    const prop = match[1];

    if (prop === "realm" && match[2]) {
      opts.realm = match[2];
    }
    if (prop === "nonce" && match[2]) {
      opts.nonce = match[2];
    }
    if (prop === "algorithm" && match[2]) {
      opts.algorithm = match[2] as AuthOptions["algorithm"];
    }

    match = WWW_AUTH_REGEX.exec(authHeader);
  }

  return opts;
}

/** Authorization header. Digest per RFC 2617 without qop; algorithm= only when not MD5. */
export function generateAuthString(
  authOptions: AuthOptions,
  username: string,
  password: string,
  requestName: string,
  url: string,
): string {
  if (authOptions.type === "Digest") {
    const hashFn = authOptions.algorithm === "SHA-256" ? getSHA256Hash : getMD5Hash;

    const ha1 = hashFn(`${username}:${authOptions.realm}:${password}`);
    const ha2 = hashFn(`${requestName}:${url}`);
    const ha3 = hashFn(`${ha1}:${authOptions.nonce}:${ha2}`);

    if (authOptions.algorithm === "MD5") {
      return (
        `Digest username="${username}",realm="${authOptions.realm}",` +
        `nonce="${authOptions.nonce}",uri="${url}",response="${ha3}"`
      );
    } else {
      return (
        `Digest username="${username}",realm="${authOptions.realm}",` +
        `nonce="${authOptions.nonce}",algorithm=${authOptions.algorithm},` +
        `uri="${url}",response="${ha3}"`
      );
    }
  } else if (authOptions.type === "Basic") {
    // btoa: ASCII credentials only.
    const b64 = btoa(`${username}:${password}`);
    return `Basic ${b64}`;
  }

  return "";
}
