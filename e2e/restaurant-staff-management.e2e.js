import { expect } from '@playwright/test';

import { test } from './fixtures/restaurant-fixtures.js';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function membershipEndpoint(restaurantId) {
  return `/api/v1/restaurants/${restaurantId}/memberships`;
}

function matchesMembershipResponse(
  response,
  restaurantId,
  method,
  action,
) {
  const pathname = new URL(response.url()).pathname;
  const collectionPath = membershipEndpoint(restaurantId);

  if (action === 'add') {
    return (
      pathname === collectionPath &&
      response.request().method() === method
    );
  }

  if (action === 'role' || action === 'revoke') {
    return (
      pathname.startsWith(`${collectionPath}/`) &&
      response.request().method() === method
    );
  }

  return (
    pathname.endsWith(`/${action}`) &&
    pathname.startsWith(`${collectionPath}/`) &&
    response.request().method() === method
  );
}

async function createRestaurantThroughBrowser({
  page,
  restaurantOwner,
  restaurantData,
  name,
}) {
  await page.goto('/restaurants');

  await expect(
    page.getByRole('heading', { name: 'Your restaurants' }),
  ).toBeVisible();

  await page.locator('[data-test="restaurant-name-input"]').fill(name);

  const creationResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());

    return (
      url.pathname === '/api/v1/restaurants' &&
      response.request().method() === 'POST'
    );
  });

  await page.locator('[data-test="create-restaurant-button"]').click();

  const creationResponse = await creationResponsePromise;

  expect(creationResponse.status()).toBe(201);

  const creationBody = await creationResponse.json();
  const restaurant = creationBody.data?.restaurant;

  expect(restaurant).toMatchObject({
    name,
    status: 'active',
    membership_role: 'owner',
  });

  expect(restaurant.id).toMatch(UUID_PATTERN);

  const storedRestaurant = await restaurantData.findById(restaurant.id);

  expect(storedRestaurant).toMatchObject({
    id: restaurant.id,
    name,
    status: 'active',
    created_by_user_id: restaurantOwner.id,
  });

  const ownerMembership = await restaurantData.findMembership(
    restaurant.id,
    restaurantOwner.id,
  );

  expect(ownerMembership).toMatchObject({
    restaurant_id: restaurant.id,
    user_id: restaurantOwner.id,
    role: 'owner',
    status: 'active',
    created_by_user_id: restaurantOwner.id,
  });

  const restaurantCard = page.locator('[data-test="restaurant-card"]');

  await expect(restaurantCard).toHaveCount(1);

  const detailsResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());

    return (
      url.pathname === `/api/v1/restaurants/${restaurant.id}` &&
      response.request().method() === 'GET'
    );
  });

  await restaurantCard
    .locator('[data-test="restaurant-details-link"]')
    .click();

  const detailsResponse = await detailsResponsePromise;

  expect(detailsResponse.status()).toBe(200);

  await expect(
    page.locator('[data-test="manage-restaurant-staff"]'),
  ).toBeVisible();

  await page.locator('[data-test="manage-restaurant-staff"]').click();

  await expect(
    page.getByRole('heading', { name: 'Staff management' }),
  ).toBeVisible();

  await expect(
    page.locator('[data-test="staff-directory"]'),
  ).toBeVisible();

  return restaurant;
}

async function addMemberThroughForm(page, restaurantId, email, role) {
  const form = page.locator('[data-test="add-member-form"]');

  await expect(form).toBeVisible();

  await form.locator('[data-test="new-member-email"]').fill(email);

  await form
    .locator('[data-test="new-member-role"]')
    .selectOption(role);

  const addResponsePromise = page.waitForResponse((response) =>
    matchesMembershipResponse(
      response,
      restaurantId,
      'POST',
      'add',
    ),
  );

  await form.locator('[data-test="add-member-submit"]').click();

  const addResponse = await addResponsePromise;

  expect(addResponse.ok()).toBe(true);

  await expect(
    page.locator('[data-test="add-member-success"]'),
  ).toHaveText('Member added successfully.');
}

function membershipCardForEmail(page, email) {
  return page
    .locator('[data-test="staff-membership-list"] > li')
    .filter({ hasText: email });
}

test.describe('Restaurant staff management journeys', () => {
  test(
    'Owner adds a member and manages every membership lifecycle transition',
    async ({
      page,
      restaurantOwner,
      restaurantData,
      testAccounts,
    }) => {
      const restaurant = await createRestaurantThroughBrowser({
        page,
        restaurantOwner,
        restaurantData,
        name: 'E2E Owner Staff Management Lifecycle',
      });

      const staffAccount = await testAccounts.create({
        name: 'E2E Staff Lifecycle User',
      });

      // Add a previously registered account as Staff.
      await addMemberThroughForm(
        page,
        restaurant.id,
        staffAccount.email,
        'staff',
      );

      let membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        restaurant_id: restaurant.id,
        user_id: staffAccount.id,
        role: 'staff',
        status: 'active',
        created_by_user_id: restaurantOwner.id,
      });

      expect(
        await restaurantData.membershipsFor(restaurant.id),
      ).toHaveLength(2);

      const staffCard = membershipCardForEmail(
        page,
        staffAccount.email,
      );

      await expect(staffCard).toHaveCount(1);
      await expect(
        staffCard.locator('[data-test="membership-role"]'),
      ).toHaveText('Staff');
      await expect(
        staffCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Active');

      // An Owner can promote an active Staff member to Administrator.
      await expect(
        staffCard.locator(
          '[data-test="membership-role-select"] option[value="administrator"]',
        ),
      ).toHaveCount(1);

      const roleResponsePromise = page.waitForResponse((response) =>
        matchesMembershipResponse(
          response,
          restaurant.id,
          'PATCH',
          'role',
        ),
      );

      await staffCard
        .locator('[data-test="membership-role-select"]')
        .selectOption('administrator');

      await staffCard
        .locator('[data-test="save-membership-role"]')
        .click();

      const roleResponse = await roleResponsePromise;

      expect(roleResponse.ok()).toBe(true);

      await expect(
        staffCard.locator('[data-test="membership-role"]'),
      ).toHaveText('Administrator');

      await expect(
        page.locator('[data-test="membership-action-success"]'),
      ).toHaveText('Membership role updated successfully.');

      membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        role: 'administrator',
        status: 'active',
      });

      // Suspend the membership and verify the persistent state.
      const suspendResponsePromise = page.waitForResponse((response) =>
        matchesMembershipResponse(
          response,
          restaurant.id,
          'POST',
          'suspend',
        ),
      );

      await staffCard
        .locator('[data-test="suspend-membership"]')
        .click();

      const suspendResponse = await suspendResponsePromise;

      expect(suspendResponse.ok()).toBe(true);

      await expect(
        page.locator('[data-test="membership-action-success"]'),
      ).toHaveText('Membership suspended successfully.');

      await expect(
        staffCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Suspended');

      membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        role: 'administrator',
        status: 'suspended',
      });

      // Reactivate the suspended membership.
      const reactivateResponsePromise = page.waitForResponse((response) =>
        matchesMembershipResponse(
          response,
          restaurant.id,
          'POST',
          'reactivate',
        ),
      );

      await staffCard
        .locator('[data-test="reactivate-membership"]')
        .click();

      const reactivateResponse = await reactivateResponsePromise;

      expect(reactivateResponse.ok()).toBe(true);

      await expect(
        page.locator('[data-test="membership-action-success"]'),
      ).toHaveText('Membership reactivated successfully.');

      await expect(
        staffCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Active');

      membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        role: 'administrator',
        status: 'active',
      });

      // Revocation requires explicit browser confirmation.
      const revokeResponsePromise = page.waitForResponse((response) =>
        matchesMembershipResponse(
          response,
          restaurant.id,
          'DELETE',
          'revoke',
        ),
      );

      page.once('dialog', async (dialog) => {
        await dialog.accept();
      });

      await staffCard
        .locator('[data-test="revoke-membership"]')
        .click();

      const revokeResponse = await revokeResponsePromise;

      expect(revokeResponse.ok()).toBe(true);

      await expect(
        page.locator('[data-test="membership-action-success"]'),
      ).toHaveText('Membership removed successfully.');

      await expect(
        staffCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Revoked');

      membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        role: 'administrator',
        status: 'revoked',
      });

      // An Owner can reactivate an existing revoked membership.
      const revokedReactivationResponsePromise = page.waitForResponse(
        (response) =>
          matchesMembershipResponse(
            response,
            restaurant.id,
            'POST',
            'reactivate',
          ),
      );

      await staffCard
        .locator('[data-test="reactivate-membership"]')
        .click();

      const revokedReactivationResponse =
        await revokedReactivationResponsePromise;

      expect(revokedReactivationResponse.ok()).toBe(true);

      await expect(
        page.locator('[data-test="membership-action-success"]'),
      ).toHaveText('Membership reactivated successfully.');

      await expect(
        staffCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Active');

      membership = await restaurantData.findMembership(
        restaurant.id,
        staffAccount.id,
      );

      expect(membership).toMatchObject({
        restaurant_id: restaurant.id,
        user_id: staffAccount.id,
        role: 'administrator',
        status: 'active',
        created_by_user_id: restaurantOwner.id,
      });

      // A browser refresh must restore the persisted membership.
      await page.reload();

      await expect(
        page.getByRole('heading', { name: 'Staff management' }),
      ).toBeVisible();

      const restoredCard = membershipCardForEmail(
        page,
        staffAccount.email,
      );

      await expect(restoredCard).toHaveCount(1);

      await expect(
        restoredCard.locator('[data-test="membership-role"]'),
      ).toHaveText('Administrator');

      await expect(
        restoredCard.locator('[data-test="membership-status"]'),
      ).toHaveText('Active');
    },
  );

  test(
    'Administrator sees only Staff memberships, cannot assign Administrator and can add Staff',
    async ({
      page,
      browser,
      restaurantOwner,
      restaurantData,
      testAccounts,
    }) => {
      const restaurant = await createRestaurantThroughBrowser({
        page,
        restaurantOwner,
        restaurantData,
        name: 'E2E Administrator Staff Management',
      });

      const administrator = await testAccounts.create({
        name: 'E2E Restaurant Administrator',
      });

      const existingStaff = await testAccounts.create({
        name: 'E2E Existing Restaurant Staff',
      });

      const administratorAddedStaff = await testAccounts.create({
        name: 'E2E Administrator Added Staff',
      });

      // The Owner creates the Administrator and an initial Staff member.
      await addMemberThroughForm(
        page,
        restaurant.id,
        administrator.email,
        'administrator',
      );

      await addMemberThroughForm(
        page,
        restaurant.id,
        existingStaff.email,
        'staff',
      );

      const administratorMembership = await restaurantData.findMembership(
        restaurant.id,
        administrator.id,
      );

      expect(administratorMembership).toMatchObject({
        restaurant_id: restaurant.id,
        user_id: administrator.id,
        role: 'administrator',
        status: 'active',
        created_by_user_id: restaurantOwner.id,
      });

      const ownerMembership = await restaurantData.findMembership(
        restaurant.id,
        restaurantOwner.id,
      );

      expect(ownerMembership).toMatchObject({
        role: 'owner',
        status: 'active',
      });

      const staffMembership = await restaurantData.findMembership(
        restaurant.id,
        existingStaff.id,
      );

      expect(staffMembership).toMatchObject({
        role: 'staff',
        status: 'active',
        created_by_user_id: restaurantOwner.id,
      });

      // Authenticate the Administrator in a separate browser context.
      const administratorContext = await browser.newContext({
        baseURL: 'http://127.0.0.1:5174',
      });

      try {
        const administratorPage = await administratorContext.newPage();

        await administratorPage.goto('/login');

        await administratorPage.getByLabel('Email').fill(
          administrator.email,
        );

        await administratorPage
          .getByLabel('Password', { exact: true })
          .fill(administrator.password);

        const loginResponsePromise = administratorPage.waitForResponse(
          (response) => {
            const url = new URL(response.url());

            return (
              url.pathname === '/api/v1/auth/login' &&
              response.request().method() === 'POST'
            );
          },
        );

        await administratorPage
          .getByRole('button', { name: 'Sign In' })
          .click();

        const loginResponse = await loginResponsePromise;

        expect(loginResponse.status()).toBe(200);

        const loginBody = await loginResponse.json();

        expect(loginBody.data?.user?.id).toBe(administrator.id);

        expect(loginBody.data?.csrf_token).toMatch(
          /^[a-f0-9]{64}$/i,
        );

        // The contextual entry point is available to an active Administrator.
        await administratorPage.goto(
          `/restaurants/${restaurant.id}`,
        );

        await expect(
          administratorPage.getByRole('heading', {
            name: 'Restaurant details',
          }),
        ).toBeVisible();

        await expect(
          administratorPage.locator(
            '[data-test="manage-restaurant-staff"]',
          ),
        ).toBeVisible();

        await administratorPage
          .locator('[data-test="manage-restaurant-staff"]')
          .click();

        await expect(
          administratorPage.getByRole('heading', {
            name: 'Staff management',
          }),
        ).toBeVisible();

        const administratorRoster = administratorPage.locator(
          '[data-test="staff-membership-list"]',
        );

        const visibleMemberships = administratorRoster.locator(':scope > li');

        // The Administrator sees Staff, not the Owner or other Administrators.
        await expect(visibleMemberships).toHaveCount(1);

        await expect(
          membershipCardForEmail(
            administratorPage,
            existingStaff.email,
          ),
        ).toHaveCount(1);

        await expect(administratorRoster).not.toContainText(
          restaurantOwner.email,
        );

        await expect(administratorRoster).not.toContainText(
          administrator.email,
        );

        // An Administrator cannot change membership roles.
        await expect(
          administratorPage.locator(
            '[data-test="membership-role-select"]',
          ),
        ).toHaveCount(0);

        await expect(
          administratorPage.locator(
            '[data-test="save-membership-role"]',
          ),
        ).toHaveCount(0);

        // The add-member role selector exposes Staff only.
        const addMemberRole = administratorPage.locator(
          '[data-test="new-member-role"]',
        );

        await expect(addMemberRole).toBeVisible();

        await expect(
          addMemberRole.locator('option[value="staff"]'),
        ).toHaveCount(1);

        await expect(
          addMemberRole.locator('option[value="administrator"]'),
        ).toHaveCount(0);

        // Administrators can still add a registered Staff member.
        await addMemberThroughForm(
          administratorPage,
          restaurant.id,
          administratorAddedStaff.email,
          'staff',
        );

        const addedMembership = await restaurantData.findMembership(
          restaurant.id,
          administratorAddedStaff.id,
        );

        expect(addedMembership).toMatchObject({
          restaurant_id: restaurant.id,
          user_id: administratorAddedStaff.id,
          role: 'staff',
          status: 'active',
          created_by_user_id: administrator.id,
        });

        await expect(visibleMemberships).toHaveCount(2);

        await expect(
          membershipCardForEmail(
            administratorPage,
            administratorAddedStaff.email,
          ),
        ).toHaveCount(1);

        await expect(administratorRoster).not.toContainText(
          administrator.email,
        );

        await expect(administratorRoster).not.toContainText(
          restaurantOwner.email,
        );
      } finally {
        await administratorContext.close();
      }
    },
  );
});
