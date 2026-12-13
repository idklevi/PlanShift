import { RAIL_CATALOG, type RailService } from '../data/railCatalog';
import type { TransportDetails } from './schemas';

export interface TrainIdentityResolution {
  number?: string;
  /** Current official/catalog name. Aliases are never used as the display name. */
  name?: string;
  verified: boolean;
  service?: RailService;
  /** A recorded name disagreed with the exact-number catalog identity. */
  conflict?: string;
}

const COMBINING = /[\u0300-\u036f]/g;
const BY_NUMBER = new Map(RAIL_CATALOG.services.map((service) => [service.number.trim(), service]));

function identityText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(COMBINING, '')
    .toLocaleLowerCase('en-IN')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Exact number lookup only. Name search never selects an identity here. */
export function serviceForExactNumber(number?: string | null): RailService | undefined {
  const normalized = number?.trim();
  return normalized ? BY_NUMBER.get(normalized) : undefined;
}

/**
 * Resolve the identity that may be displayed. For a known exact number the
 * catalog name wins over manually entered, saved or provider-supplied text.
 * An unknown number keeps the recorded name but is explicitly unverified.
 */
export function resolveTrainIdentity(number?: string | null, recordedName?: string | null): TrainIdentityResolution {
  const normalizedNumber = number?.trim();
  const recorded = recordedName?.trim();
  const service = serviceForExactNumber(normalizedNumber);
  if (!service) {
    return {
      ...(normalizedNumber ? { number: normalizedNumber } : {}),
      ...(recorded ? { name: recorded } : {}),
      verified: false,
    };
  }

  const acceptableNames = new Set(
    [service.name, ...service.aliases]
      .map(identityText)
      .filter(Boolean),
  );
  const mismatch = Boolean(recorded && !acceptableNames.has(identityText(recorded)));
  const conflict = mismatch
    ? `Recorded name “${recorded}” does not match verified train ${service.number}. Showing “${service.name}”.`
    : undefined;

  return {
    number: service.number,
    name: service.name,
    verified: true,
    service,
    ...(conflict ? { conflict } : {}),
  };
}

/** Canonicalize before persistence so saved journeys retain a verified name. */
export function canonicalizeTransportIdentity(t: TransportDetails): TransportDetails {
  const resolved = resolveTrainIdentity(t.serviceNumber, t.serviceName);
  const { serviceIdentityNote: existingNote, ...rest } = t;
  return {
    ...rest,
    ...(resolved.number ? { serviceNumber: resolved.number } : {}),
    ...(resolved.name ? { serviceName: resolved.name } : {}),
    ...(resolved.conflict
      ? { serviceIdentityNote: resolved.conflict }
      : existingNote
        ? { serviceIdentityNote: existingNote }
        : {}),
  };
}

/** Number · name, using only a verified current name when the number is known. */
export function trainIdentityLabel(number?: string | null, recordedName?: string | null, separator = ' · '): string {
  const resolved = resolveTrainIdentity(number, recordedName);
  const name = resolved.name && resolved.name !== resolved.number ? resolved.name : null;
  return [resolved.number, name].filter(Boolean).join(separator);
}
