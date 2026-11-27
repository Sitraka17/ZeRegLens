import { describe, expect, it } from 'vitest';
import {
  DATA_COLLECTION_BUILD,
  hasWebsiteContentPermission,
  requestWebsiteContentPermission,
} from '@/ai/data-collection';
import { spyPermission } from './fake-ai';

const WEBSITE_CONTENT = { data_collection: ['websiteContent'] };

describe('DATA_COLLECTION_BUILD', () => {
  it('is false outside the Firefox build, although Vitest gives import.meta.env.FIREFOX as the string "false"', () => {
    expect(DATA_COLLECTION_BUILD).toBe(false);
  });
});

describe('requestWebsiteContentPermission', () => {
  it('calls permissions.request synchronously, so that it runs inside the user activation of the click', () => {
    const request = spyPermission('request').mockResolvedValue(true);
    const pending = requestWebsiteContentPermission();
    // Nothing was awaited: the request is already made when the function returns.
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(WEBSITE_CONTENT);
    return expect(pending).resolves.toBe(true);
  });

  it('resolves to false when the user declines', async () => {
    spyPermission('request').mockResolvedValue(false);
    await expect(requestWebsiteContentPermission()).resolves.toBe(false);
  });

  it('resolves to false when the request fails on a browser that knows data_collection', async () => {
    spyPermission('request').mockRejectedValue(new Error('not from a user input handler'));
    spyPermission('getAll').mockResolvedValue({
      origins: [],
      permissions: [],
      data_collection: [],
    });
    await expect(requestWebsiteContentPermission()).resolves.toBe(false);
  });

  it('resolves to true on a browser without data collection permissions, even when the call throws at once', async () => {
    spyPermission('request').mockImplementation(() => {
      throw new TypeError('Type error for parameter permissions (Unexpected property "data_collection")');
    });
    spyPermission('getAll').mockResolvedValue({ origins: [], permissions: [] });
    await expect(requestWebsiteContentPermission()).resolves.toBe(true);
  });
});

describe('hasWebsiteContentPermission', () => {
  it('reads the permission', async () => {
    const contains = spyPermission('contains').mockResolvedValue(true);
    await expect(hasWebsiteContentPermission()).resolves.toBe(true);
    expect(contains).toHaveBeenCalledWith(WEBSITE_CONTENT);
    contains.mockResolvedValue(false);
    await expect(hasWebsiteContentPermission()).resolves.toBe(false);
  });

  it('answers no when nothing can be read at all', async () => {
    spyPermission('contains').mockRejectedValue(new Error('broken'));
    spyPermission('getAll').mockRejectedValue(new Error('broken too'));
    await expect(hasWebsiteContentPermission()).resolves.toBe(false);
  });
});
