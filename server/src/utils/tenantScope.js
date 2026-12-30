import { getTenant } from './tenantContext.js';

export class TenantScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantScopeError';
  }
}

// Queries that were deliberately marked as cross-tenant
const allowed = new WeakSet();

// Use only when a query MUST span organizations, and say why in a comment
export function unscoped(query) {
  allowed.add(query);
  return query;
}

const QUERY_OPS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'countDocuments',
  'distinct',
];

function sameOrg(value, activeOrgId) {
  if (value === undefined || value === null) return false;
  // Anything that is not exactly the active org id (an operator like $ne, another id) fails
  return String(value) === activeOrgId;
}

// Add to every model that belongs to one organization (the schema needs an orgId field)
export function tenantPlugin(schema) {
  if (!schema.path('orgId')) {
    throw new Error('tenantPlugin needs an orgId field on the schema');
  }

  schema.pre(QUERY_OPS, { document: false, query: true }, function () {
    const tenant = getTenant();
    if (!tenant || allowed.has(this)) return;

    if (!sameOrg(this.getFilter().orgId, tenant.orgId)) {
      throw new TenantScopeError(
        `${this.model.modelName}.${this.op} ran without the active organization in its filter`
      );
    }
  });

  schema.pre('aggregate', function () {
    const tenant = getTenant();
    if (!tenant || allowed.has(this)) return;

    const first = this.pipeline()[0];
    if (!first || !first.$match || !sameOrg(first.$match.orgId, tenant.orgId)) {
      throw new TenantScopeError('Aggregations must start with a $match on the active organization');
    }
  });

  schema.pre('validate', function () {
    const tenant = getTenant();
    if (!tenant) return;

    if (String(this.orgId) !== tenant.orgId) {
      throw new TenantScopeError('Cannot save a document that belongs to a different organization');
    }
  });
}

// Queries that always include the organization. orgId goes LAST so a caller cannot override it.
export function scoped(Model, orgId) {
  if (!orgId) throw new Error('scoped() needs an organization id');

  const withOrg = (filter = {}) => ({ ...filter, orgId });
  const stamp = (data) =>
    Array.isArray(data) ? data.map((d) => ({ ...d, orgId })) : { ...data, orgId };

  return {
    find: (filter, projection, options) => Model.find(withOrg(filter), projection, options),
    findOne: (filter, projection, options) => Model.findOne(withOrg(filter), projection, options),
    findById: (id, projection, options) => Model.findOne(withOrg({ _id: id }), projection, options),
    exists: (filter) => Model.exists(withOrg(filter)),
    countDocuments: (filter) => Model.countDocuments(withOrg(filter)),
    findOneAndUpdate: (filter, update, options) =>
      Model.findOneAndUpdate(withOrg(filter), update, options),
    updateOne: (filter, update, options) => Model.updateOne(withOrg(filter), update, options),
    updateMany: (filter, update, options) => Model.updateMany(withOrg(filter), update, options),
    deleteOne: (filter, options) => Model.deleteOne(withOrg(filter), options),
    deleteMany: (filter, options) => Model.deleteMany(withOrg(filter), options),
    create: (data, options) =>
      options === undefined ? Model.create(stamp(data)) : Model.create(stamp(data), options),
  };
}
