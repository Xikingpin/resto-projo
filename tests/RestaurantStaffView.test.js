import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  flushPromises,
  mount,
} from '@vue/test-utils';

const staffMocks = vi.hoisted(() => ({
  getRestaurant: vi.fn(),
  getRestaurantMemberships: vi.fn(),
  createRestaurantMembership: vi.fn(),
  updateRestaurantMembershipRole: vi.fn(),
  suspendRestaurantMembership: vi.fn(),
  reactivateRestaurantMembership: vi.fn(),
  revokeRestaurantMembership: vi.fn(),
  invalidateSession: vi.fn(),
}));

vi.mock('../src/services/api.js', () => ({
  getRestaurant: staffMocks.getRestaurant,
  getRestaurantMemberships: staffMocks.getRestaurantMemberships,
  createRestaurantMembership: staffMocks.createRestaurantMembership,
  updateRestaurantMembershipRole: staffMocks.updateRestaurantMembershipRole,
  suspendRestaurantMembership: staffMocks.suspendRestaurantMembership,
  reactivateRestaurantMembership: staffMocks.reactivateRestaurantMembership,
  revokeRestaurantMembership: staffMocks.revokeRestaurantMembership,
}));

vi.mock('../src/stores/auth.js', () => ({
  authStore: {
    state: {
      csrfToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    },
    invalidateSession: staffMocks.invalidateSession,
  },
}));

import RestaurantStaffView from '../src/views/RestaurantStaffView.vue';

const validRestaurant = (overrides = {}) => ({
  id: 'restaurant-123',
  name: 'The Green Fork',
  status: 'active',
  membership_role: 'owner',
  ...overrides,
});

const validMembership = (overrides = {}) => ({
  id: 'membership-123',
  restaurant_id: 'restaurant-123',
  role: 'staff',
  status: 'active',
  created_at: '2026-12-29T10:00:00.000Z',
  updated_at: '2026-12-29T10:00:00.000Z',
  user: {
    id: 'user-123',
    name: 'Example Staff Member',
    email: 'staff@example.com',
  },
  ...overrides,
});

function deferred() {
  let resolve;
  let reject;

  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return {
    promise,
    resolve,
    reject,
  };
}

describe('RestaurantStaffView', () => {
  let mountedWrappers = [];

  function createStaffWrapper({
    id = 'restaurant-123',
    fullPath = `/restaurants/${id}/staff`,
  } = {}) {
    const replace = vi.fn().mockResolvedValue(undefined);

    const wrapper = mount(RestaurantStaffView, {
      props: {
        id,
      },
      global: {
        mocks: {
          $router: {
            replace,
          },
          $route: {
            fullPath,
          },
        },
        stubs: {
          RouterLink: true,
        },
      },
    });

    mountedWrappers.push(wrapper);

    return {
      wrapper,
      replace,
    };
  }

  beforeEach(() => {
    mountedWrappers = [];

    staffMocks.getRestaurant.mockReset();
    staffMocks.getRestaurantMemberships.mockReset();
    staffMocks.createRestaurantMembership.mockReset();
    staffMocks.updateRestaurantMembershipRole.mockReset();
    staffMocks.suspendRestaurantMembership.mockReset();
    staffMocks.reactivateRestaurantMembership.mockReset();
    staffMocks.revokeRestaurantMembership.mockReset();
    staffMocks.invalidateSession.mockReset();

    staffMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant(),
      },
    });

    staffMocks.getRestaurantMemberships.mockResolvedValue({
      data: {
        memberships: [
          validMembership(),
        ],
      },
    });
  });

  afterEach(() => {
    mountedWrappers.forEach((wrapper) => wrapper.unmount());
    delete window.confirm;
    vi.restoreAllMocks();
  });

  it('shows loading while restaurant and membership requests are pending', () => {
    staffMocks.getRestaurant.mockReturnValue(new Promise(() => {}));
    staffMocks.getRestaurantMemberships.mockReturnValue(
      new Promise(() => {}),
    );

    const { wrapper } = createStaffWrapper();

    expect(
      wrapper.find('[data-test="staff-loading"]').exists(),
    ).toBe(true);

    expect(staffMocks.getRestaurant).toHaveBeenCalledWith(
      'restaurant-123',
    );

    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledWith(
      'restaurant-123',
    );

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);
  });

  it.each([
    {
      role: 'owner',
      canAddStaff: true,
      canAddAdministrator: true,
    },
    {
      role: 'administrator',
      canAddStaff: true,
      canAddAdministrator: false,
    },
  ])(
    'derives add-member capabilities from the selected restaurant $role role',
    async ({ role, canAddStaff, canAddAdministrator }) => {
      staffMocks.getRestaurant.mockResolvedValueOnce({
        data: {
          restaurant: validRestaurant({
            membership_role: role,
          }),
        },
      });

      const { wrapper } = createStaffWrapper();
      await flushPromises();

      expect(wrapper.vm.restaurantRole).toBe(role);
      expect(wrapper.vm.canManageStaff).toBe(true);
      expect(wrapper.vm.canAddStaff).toBe(canAddStaff);
      expect(wrapper.vm.canAddAdministrator).toBe(
        canAddAdministrator,
      );
    },
  );

  it('does not render a staff roster for a Staff restaurant member', async () => {
    staffMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({
          membership_role: 'staff',
        }),
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(wrapper.vm.canManageStaff).toBe(false);
    expect(wrapper.vm.canAddStaff).toBe(false);
    expect(wrapper.vm.canAddAdministrator).toBe(false);

    expect(
      wrapper.find('[data-test="staff-not-found"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);
  });

  it('allows an Owner to manage eligible non-Owner membership lifecycle operations', async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    const activeStaff = wrapper.vm.memberships[0];

    const suspendedStaff = {
      ...activeStaff,
      status: 'suspended',
    };

    const revokedStaff = {
      ...activeStaff,
      status: 'revoked',
    };

    const ownerMembership = {
      ...activeStaff,
      role: 'owner',
    };

    expect(wrapper.vm.canChangeMembershipRole(activeStaff)).toBe(true);
    expect(wrapper.vm.canSuspendMembership(activeStaff)).toBe(true);
    expect(wrapper.vm.canReactivateMembership(suspendedStaff)).toBe(true);
    expect(wrapper.vm.canReactivateMembership(revokedStaff)).toBe(true);
    expect(wrapper.vm.canRevokeMembership(activeStaff)).toBe(true);
    expect(wrapper.vm.canRevokeMembership(suspendedStaff)).toBe(true);

    expect(wrapper.vm.canChangeMembershipRole(ownerMembership)).toBe(false);
    expect(wrapper.vm.canSuspendMembership(ownerMembership)).toBe(false);
    expect(wrapper.vm.canReactivateMembership(ownerMembership)).toBe(false);
    expect(wrapper.vm.canRevokeMembership(ownerMembership)).toBe(false);
  });

  it('restricts Administrator lifecycle operations to Staff memberships', async () => {
    staffMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({
          membership_role: 'administrator',
        }),
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    const activeStaff = wrapper.vm.memberships[0];

    const activeAdministrator = {
      ...activeStaff,
      role: 'administrator',
    };

    const activeOwner = {
      ...activeStaff,
      role: 'owner',
    };

    expect(wrapper.vm.canChangeMembershipRole(activeStaff)).toBe(false);
    expect(wrapper.vm.canChangeMembershipRole(activeAdministrator)).toBe(false);

    expect(wrapper.vm.canSuspendMembership(activeStaff)).toBe(true);
    expect(wrapper.vm.canRevokeMembership(activeStaff)).toBe(true);

    expect(
      wrapper.vm.canReactivateMembership({
        ...activeStaff,
        status: 'suspended',
      }),
    ).toBe(true);

    expect(wrapper.vm.canSuspendMembership(activeAdministrator)).toBe(false);
    expect(wrapper.vm.canRevokeMembership(activeAdministrator)).toBe(false);
    expect(wrapper.vm.canReactivateMembership({
      ...activeAdministrator,
      status: 'revoked',
    })).toBe(false);

    expect(wrapper.vm.canSuspendMembership(activeOwner)).toBe(false);
    expect(wrapper.vm.canRevokeMembership(activeOwner)).toBe(false);
  });

  it('rejects membership records belonging to another restaurant', async () => {
    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [
          validMembership({
            restaurant_id: 'restaurant-456',
          }),
        ],
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-error"]').exists(),
    ).toBe(true);

    expect(wrapper.vm.memberships).toEqual([]);
    expect(wrapper.vm.canManageStaff).toBe(false);
  });
  it('renders only approved membership profile fields and restaurant roles', async () => {
    staffMocks.getRestaurantMemberships.mockResolvedValue({
      data: {
        memberships: [
          validMembership({
            user: {
              id: 'user-123',
              name: 'Example Staff Member',
              email: 'staff@example.com',
              password_hash: 'PRIVATE_HASH',
              internal_notes: 'PRIVATE_INTERNAL_NOTES',
              reset_token: 'PRIVATE_RESET_TOKEN',
            },
            creator_user_id: 'PRIVATE_CREATOR_ID',
            audit_metadata: 'PRIVATE_AUDIT_METADATA',
          }),
        ],
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="staff-restaurant-name"]').text(),
    ).toBe('The Green Fork');

    expect(
      wrapper.find('[data-test="staff-member-count"]').text(),
    ).toBe('1 member');

    expect(
      wrapper.find('[data-test="staff-member-membership-123"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain('Example Staff Member');
    expect(wrapper.text()).toContain('staff@example.com');
    expect(
      wrapper.find('[data-test="membership-role"]').text(),
    ).toBe('Staff');
    expect(
      wrapper.find('[data-test="membership-status"]').text(),
    ).toBe('Active');

    expect(wrapper.vm.memberships).toEqual([
      {
        id: 'membership-123',
        restaurantId: 'restaurant-123',
        name: 'Example Staff Member',
        email: 'staff@example.com',
        role: 'staff',
        roleDraft: 'staff',
        status: 'active',
      },
    ]);

    const renderedText = wrapper.text();

    expect(renderedText).not.toContain('PRIVATE_HASH');
    expect(renderedText).not.toContain('PRIVATE_INTERNAL_NOTES');
    expect(renderedText).not.toContain('PRIVATE_RESET_TOKEN');
    expect(renderedText).not.toContain('PRIVATE_CREATOR_ID');
    expect(renderedText).not.toContain('PRIVATE_AUDIT_METADATA');
  });

  it('renders the empty state when the authorized roster contains no memberships', async () => {
    staffMocks.getRestaurantMemberships.mockResolvedValue({
      data: {
        memberships: [],
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="staff-empty"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'There are no visible staff memberships in this restaurant yet.',
    );

    expect(
      wrapper.find('[data-test="staff-membership-list"]').exists(),
    ).toBe(false);
  });

  it('shows the unavailable state when membership access is not authorized', async () => {
    staffMocks.getRestaurantMemberships.mockRejectedValue({
      status: 404,
      code: 'MEMBERSHIP_NOT_FOUND',
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-not-found"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);

    expect(
      wrapper.find('[data-test="staff-error"]').exists(),
    ).toBe(false);
  });

  it('shows a safe network error and retries successfully', async () => {
    staffMocks.getRestaurantMemberships.mockRejectedValueOnce({
      code: 'NETWORK_ERROR',
      message: 'PRIVATE_INTERNAL_NETWORK_DIAGNOSTIC',
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).toContain(
      'Unable to reach the server. Check your connection and try again.',
    );

    expect(wrapper.text()).not.toContain(
      'PRIVATE_INTERNAL_NETWORK_DIAGNOSTIC',
    );

    await wrapper.find('[data-test="retry-staff-directory"]').trigger('click');
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(true);

    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed membership response data instead of rendering it', async () => {
    staffMocks.getRestaurantMemberships.mockResolvedValue({
      data: {
        memberships: [
          {
            id: 'membership-123',
            role: 'superuser',
            status: 'active',
            user: {
              name: 'Example',
              email: 'example@example.com',
            },
          },
        ],
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-error"]').exists(),
    ).toBe(true);

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);
  });

  it('rejects a restaurant response that does not match the selected restaurant ID', async () => {
    staffMocks.getRestaurant.mockResolvedValue({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'Another Restaurant',
        }),
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(
      wrapper.find('[data-test="staff-error"]').exists(),
    ).toBe(true);

    expect(wrapper.text()).not.toContain('Another Restaurant');
    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);
  });

  it('invalidates the session and redirects to login after an unauthenticated response', async () => {
    staffMocks.getRestaurantMemberships.mockRejectedValue({
      status: 401,
      code: 'UNAUTHENTICATED',
    });

    const { wrapper, replace } = createStaffWrapper({
      fullPath: '/restaurants/restaurant-123/staff?view=all',
    });

    await flushPromises();

    expect(staffMocks.invalidateSession).toHaveBeenCalledOnce();

    expect(replace).toHaveBeenCalledWith({
      name: 'login',
      query: {
        redirect: '/restaurants/restaurant-123/staff?view=all',
      },
    });

    expect(
      wrapper.find('[data-test="staff-directory"]').exists(),
    ).toBe(false);
  });

  it('ignores stale responses after switching to another restaurant', async () => {
    const firstRestaurant = deferred();
    const firstMemberships = deferred();
    const secondRestaurant = deferred();
    const secondMemberships = deferred();

    staffMocks.getRestaurant
      .mockReturnValueOnce(firstRestaurant.promise)
      .mockReturnValueOnce(secondRestaurant.promise);

    staffMocks.getRestaurantMemberships
      .mockReturnValueOnce(firstMemberships.promise)
      .mockReturnValueOnce(secondMemberships.promise);

    const { wrapper } = createStaffWrapper({
      id: 'restaurant-123',
    });

    await wrapper.setProps({
      id: 'restaurant-456',
    });

    secondRestaurant.resolve({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'The Blue Spoon',
        }),
      },
    });

    secondMemberships.resolve({
      data: {
        memberships: [
          validMembership({
            id: 'membership-456',
            restaurant_id: 'restaurant-456',
            user: {
              id: 'user-456',
              name: 'Second Restaurant Staff',
              email: 'second@example.com',
            },
          }),
        ],
      },
    });

    await flushPromises();

    expect(wrapper.vm.restaurantName).toBe('The Blue Spoon');
    expect(wrapper.vm.memberships[0].name).toBe(
      'Second Restaurant Staff',
    );

    firstRestaurant.resolve({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-123',
          name: 'The Green Fork',
        }),
      },
    });

    firstMemberships.resolve({
      data: {
        memberships: [
          validMembership({
            id: 'membership-123',
            user: {
              id: 'user-123',
              name: 'First Restaurant Staff',
              email: 'first@example.com',
            },
          }),
        ],
      },
    });

    await flushPromises();

    expect(wrapper.vm.id).toBe('restaurant-456');
    expect(wrapper.vm.restaurantName).toBe('The Blue Spoon');
    expect(wrapper.vm.memberships[0].name).toBe(
      'Second Restaurant Staff',
    );

    expect(wrapper.text()).not.toContain('First Restaurant Staff');
    expect(wrapper.text()).not.toContain('The Green Fork');
  });
  it('keeps the add-member form enabled after switching restaurants during a pending request', async () => {
    const pendingCreation = deferred();
    const { wrapper } = createStaffWrapper();

    await flushPromises();

    staffMocks.createRestaurantMembership.mockReturnValueOnce(
      pendingCreation.promise,
    );

    await wrapper.find('[data-test="new-member-email"]').setValue(
      'pending@example.com',
    );

    await wrapper.find('[data-test="add-member-form"]').trigger('submit');

    expect(wrapper.vm.isSubmittingMember).toBe(true);
    expect(
      wrapper.find('[data-test="add-member-submit"]').element.disabled,
    ).toBe(true);

    staffMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({
          id: 'restaurant-456',
          name: 'The Blue Spoon',
        }),
      },
    });

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [
          validMembership({
            id: 'membership-456',
            restaurant_id: 'restaurant-456',
            user: {
              id: 'user-456',
              name: 'Second Restaurant Staff',
              email: 'second@example.com',
            },
          }),
        ],
      },
    });

    await wrapper.setProps({
      id: 'restaurant-456',
    });

    await flushPromises();

    expect(wrapper.vm.restaurantName).toBe('The Blue Spoon');
    expect(wrapper.vm.memberships).toHaveLength(1);
    expect(wrapper.vm.memberships[0].name).toBe(
      'Second Restaurant Staff',
    );

    expect(wrapper.vm.isSubmittingMember).toBe(false);
    expect(
      wrapper.find('[data-test="add-member-submit"]').element.disabled,
    ).toBe(false);

    pendingCreation.resolve({
      data: {
        membership: validMembership(),
      },
    });

    await flushPromises();

    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledTimes(2);
    expect(wrapper.vm.restaurantName).toBe('The Blue Spoon');
    expect(wrapper.vm.memberships[0].name).toBe(
      'Second Restaurant Staff',
    );
  });
  it('ignores a pending add-member response after the component unmounts', async () => {
    const pendingCreation = deferred();
    const { wrapper } = createStaffWrapper();

    await flushPromises();

    staffMocks.createRestaurantMembership.mockReturnValueOnce(
      pendingCreation.promise,
    );

    await wrapper.find('[data-test="new-member-email"]').setValue(
      'unmount@example.com',
    );

    await wrapper.find('[data-test="add-member-form"]').trigger('submit');

    expect(wrapper.vm.isSubmittingMember).toBe(true);
    expect(staffMocks.createRestaurantMembership).toHaveBeenCalledOnce();

    wrapper.unmount();

    pendingCreation.resolve({
      data: {
        membership: validMembership(),
      },
    });

    await flushPromises();

    // The stale continuation must not trigger a roster refresh.
    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledOnce();
  });
  it("adds an existing user as Staff and refreshes the roster", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [
          validMembership(),
          validMembership({
            id: "membership-new",
            user: {
              id: "user-new",
              name: "New Team Member",
              email: "new@example.com",
            },
          }),
        ],
      },
    });

    await wrapper.find(`[data-test="new-member-email"]`).setValue("new@example.com");
    await wrapper.find(`[data-test="add-member-form"]`).trigger("submit");
    await flushPromises();

    expect(staffMocks.createRestaurantMembership).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      email: "new@example.com",
      role: "staff",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(wrapper.text()).toContain("New Team Member");
    expect(wrapper.text()).toContain("new@example.com");
    expect(wrapper.find(`[data-test="add-member-success"]`).text()).toContain("Member added successfully.");
    expect(wrapper.find(`[data-test="new-member-email"]`).element.value).toBe("");
  });

  it("allows an Owner to add an Administrator", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(wrapper.find(`option[value="administrator"]`).exists()).toBe(true);
    await wrapper.find(`[data-test="new-member-email"]`).setValue("admin@example.com");
    await wrapper.find(`[data-test="new-member-role"]`).setValue("administrator");
    await wrapper.find(`[data-test="add-member-form"]`).trigger("submit");
    await flushPromises();

    expect(staffMocks.createRestaurantMembership).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      email: "admin@example.com",
      role: "administrator",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
  });

  it("prevents an Administrator from assigning the Administrator role", async () => {
    staffMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({ membership_role: "administrator" }),
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(wrapper.find(`option[value="administrator"]`).exists()).toBe(false);
    await wrapper.find(`[data-test="new-member-email"]`).setValue("another@example.com");
    wrapper.vm.newMemberRole = "administrator";
    await wrapper.vm.$nextTick();
    await wrapper.find(`[data-test="add-member-form"]`).trigger("submit");
    await flushPromises();

    expect(staffMocks.createRestaurantMembership).not.toHaveBeenCalled();
    expect(wrapper.find(`[data-test="add-member-error"]`).exists()).toBe(true);
  });

  it("shows actionable feedback for an existing membership conflict", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.createRestaurantMembership.mockRejectedValueOnce({
      status: 409,
      code: "CONFLICT",
    });

    await wrapper.find(`[data-test="new-member-email"]`).setValue("existing@example.com");
    await wrapper.find(`[data-test="add-member-form"]`).trigger("submit");
    await flushPromises();

    expect(staffMocks.createRestaurantMembership).toHaveBeenCalledTimes(1);
    expect(wrapper.find(`[data-test="add-member-error"]`).text()).toContain("already has a membership");
    expect(wrapper.find(`[data-test="add-member-submit"]`).element.disabled).toBe(false);
  });

  it("reports successful creation when the roster refresh fails", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockRejectedValueOnce({
      code: "NETWORK_ERROR",
    });

    await wrapper.find(`[data-test="new-member-email"]`).setValue("refresh@example.com");
    await wrapper.find(`[data-test="add-member-form"]`).trigger("submit");
    await flushPromises();

    expect(staffMocks.createRestaurantMembership).toHaveBeenCalledTimes(1);
    expect(wrapper.find(`[data-test="add-member-success"]`).text()).toContain("Member added, but the directory could not be refreshed.");
  });

  it("updates an active membership role and refreshes the roster", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [validMembership({ role: "administrator" })],
      },
    });

    await wrapper.find("[data-test=membership-role-select]").setValue("administrator");
    await wrapper.find("[data-test=save-membership-role]").trigger("click");
    await flushPromises();

    expect(staffMocks.updateRestaurantMembershipRole).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      membershipId: "membership-123",
      role: "administrator",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(wrapper.find("[data-test=membership-role]").text()).toBe("Administrator");
    expect(wrapper.find("[data-test=membership-action-success]").text()).toContain("Membership role updated successfully.");
  });

  it("suspends an active membership and refreshes the roster", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [validMembership({ status: "suspended" })],
      },
    });

    await wrapper.find("[data-test=suspend-membership]").trigger("click");
    await flushPromises();

    expect(staffMocks.suspendRestaurantMembership).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      membershipId: "membership-123",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(wrapper.find("[data-test=membership-status]").text()).toBe("Suspended");
    expect(wrapper.find("[data-test=membership-action-success]").text()).toContain("Membership suspended successfully.");
  });

  it("reactivates a suspended membership and refreshes the roster", async () => {
    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [validMembership({ status: "suspended" })],
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: {
        memberships: [validMembership({ status: "active" })],
      },
    });

    await wrapper.find("[data-test=reactivate-membership]").trigger("click");
    await flushPromises();

    expect(staffMocks.reactivateRestaurantMembership).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      membershipId: "membership-123",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(wrapper.find("[data-test=membership-status]").text()).toBe("Active");
    expect(wrapper.find("[data-test=membership-action-success]").text()).toContain("Membership reactivated successfully.");
  });

  it("requires confirmation before revoking a membership", async () => {
    const confirmation = vi.fn().mockReturnValue(true);
    Object.defineProperty(window, "confirm", {
      configurable: true,
      writable: true,
      value: confirmation,
    });
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.getRestaurantMemberships.mockResolvedValueOnce({
      data: { memberships: [] },
    });

    await wrapper.find("[data-test=revoke-membership]").trigger("click");
    await flushPromises();

    expect(confirmation).toHaveBeenCalledWith(expect.stringContaining("Example Staff Member"));
    expect(staffMocks.revokeRestaurantMembership).toHaveBeenCalledWith({
      restaurantId: "restaurant-123",
      membershipId: "membership-123",
      csrfToken: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    });
    expect(wrapper.find("[data-test=staff-empty]").exists()).toBe(true);
    expect(wrapper.find("[data-test=membership-action-success]").text()).toContain("Membership removed successfully.");
  });

  it("does not revoke a membership when confirmation is cancelled", async () => {
    const confirmation = vi.fn().mockReturnValue(false);
    Object.defineProperty(window, "confirm", {
      configurable: true,
      writable: true,
      value: confirmation,
    });
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    await wrapper.find("[data-test=revoke-membership]").trigger("click");
    await flushPromises();

    expect(confirmation).toHaveBeenCalledTimes(1);
    expect(staffMocks.revokeRestaurantMembership).not.toHaveBeenCalled();
    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledTimes(1);
    expect(wrapper.find("[data-test=membership-action-success]").exists()).toBe(false);
  });

  it("allows Administrators to suspend Staff but not change roles", async () => {
    staffMocks.getRestaurant.mockResolvedValueOnce({
      data: {
        restaurant: validRestaurant({ membership_role: "administrator" }),
      },
    });

    const { wrapper } = createStaffWrapper();
    await flushPromises();

    expect(wrapper.find("[data-test=membership-role-select]").exists()).toBe(false);
    expect(wrapper.find("[data-test=suspend-membership]").exists()).toBe(true);

    await wrapper.find("[data-test=suspend-membership]").trigger("click");
    await flushPromises();

    expect(staffMocks.suspendRestaurantMembership).toHaveBeenCalledTimes(1);
    expect(staffMocks.updateRestaurantMembershipRole).not.toHaveBeenCalled();
  });

  it("shows a permission error when the server rejects a membership action", async () => {
    const { wrapper } = createStaffWrapper();
    await flushPromises();

    staffMocks.suspendRestaurantMembership.mockRejectedValueOnce({ status: 403 });

    await wrapper.find("[data-test=suspend-membership]").trigger("click");
    await flushPromises();

    expect(wrapper.find("[data-test=membership-action-error]").text()).toContain("permission");
    expect(staffMocks.getRestaurantMemberships).toHaveBeenCalledTimes(1);
  });

});
