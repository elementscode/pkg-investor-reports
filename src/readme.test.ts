import { AuthError, ForbiddenError, Request, Response, session, test, equal } from "@elements/app";
import { configure } from "./configure";
import { burningNumbers, tiedStatements } from "./fixtures";
import { InvestorReportsAction, ShareClassKind } from "./models";
import loadCapTable from "./pages/cap-table";
import loadInvestorHome from "./pages/investor-home";
import { createShareClass } from "./rpc";

/*
 * The README's `authorize` example, written here as the README prints it,
 * so the build type checks it and the tests below run it. `auth` stands in
 * for `@elements/auth`, which this package does not import: its
 * requireUser does what that package's does, from a list of users the test
 * writes.
 */

const ROLES = new Map<string, string[]>();

const auth = {
  /* The signed-in user with their roles. Throws AuthError for nobody. */
  requireUser(): { id: string; roles: string[] } {
    if (!session.isLoggedIn()) {
      throw new AuthError();
    }

    return { id: session.userId(), roles: ROLES.get(session.userId()) ?? [] };
  },
};

function authorize(action: InvestorReportsAction): boolean {
  const roles = auth.requireUser().roles;

  switch (action) {
    case InvestorReportsAction.Manage:
      return roles.includes("owner");

    case InvestorReportsAction.Read:
      return roles.includes("owner") || roles.includes("investor");

    default:
      return false;
  }
}

const ACTIONS = [InvestorReportsAction.Manage, InvestorReportsAction.Read];

const REQUEST = {} as Request;

const RESPONSE = {} as Response;

/* Signs in a new user who holds the roles, and configures the package as the README does. */
function signInWith(roles: string[]): void {
  const id = crypto.randomUUID();

  ROLES.set(id, roles);
  session.login(id);
  configure({}, { authorize, numbers: burningNumbers, statements: tiedStatements });
}

/* What a call throws, or null when it returns. */
async function thrownBy(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }

  return null;
}

test("the readme's authorize example", () => {
  test("it refuses nobody for both actions, and the package's pages with it", async () => {
    for (const action of ACTIONS) {
      equal((await thrownBy(() => authorize(action))) instanceof AuthError, true, InvestorReportsAction[action]);
    }

    configure({}, { authorize, numbers: burningNumbers, statements: tiedStatements });

    equal((await thrownBy(() => loadInvestorHome(REQUEST, RESPONSE))) instanceof AuthError, true);
    equal((await thrownBy(() => loadCapTable(REQUEST, RESPONSE))) instanceof AuthError, true);
  });

  test("it refuses a signed-in user with no role for both actions", async () => {
    signInWith([]);

    for (const action of ACTIONS) {
      equal(authorize(action), false, InvestorReportsAction[action]);
    }

    equal((await thrownBy(() => loadInvestorHome(REQUEST, RESPONSE))) instanceof ForbiddenError, true);
    equal((await thrownBy(() => loadCapTable(REQUEST, RESPONSE))) instanceof ForbiddenError, true);

    const refused = await thrownBy(() => createShareClass({ name: "Common", kind: ShareClassKind.Common }));

    equal(refused instanceof ForbiddenError, true);
  });

  test("it allows an investor to read and not to manage", async () => {
    signInWith(["investor"]);

    equal(authorize(InvestorReportsAction.Read), true);
    equal(authorize(InvestorReportsAction.Manage), false);
    equal(authorize(99 as InvestorReportsAction), false, "an action it does not know");

    const home = loadInvestorHome(REQUEST, RESPONSE);

    equal(home.title, "Investor Reports");
    equal(home.today, null);
    equal((await thrownBy(() => loadCapTable(REQUEST, RESPONSE))) instanceof ForbiddenError, true);
  });

  test("it allows the owner both actions", () => {
    signInWith(["owner"]);

    for (const action of ACTIONS) {
      equal(authorize(action), true, InvestorReportsAction[action]);
    }

    equal(loadCapTable(REQUEST, RESPONSE).title, "Cap Table");
    equal(loadInvestorHome(REQUEST, RESPONSE).today?.currency, "USD");
    equal(createShareClass({ name: `Common ${crypto.randomUUID()}`, kind: ShareClassKind.Common }).kind, ShareClassKind.Common);
  });
});
