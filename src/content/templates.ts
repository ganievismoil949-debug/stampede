// Starter architectures for the sandbox. Each one is a realistic, working design
// that is fun to break with the chaos tools.
import { design, edge, node } from '../engine/build';
import type { Design } from '../engine/types';

export interface Template {
  id: string;
  name: string;
  description: string;
  tags: string[];
  design: Design;
}

const X = (col: number) => col * 290;
const Y = (row: number) => row * 170;

export const TEMPLATES: Template[] = [
  {
    id: 'three-tier',
    name: 'Classic web app',
    description: 'Load balancer, stateless app servers, a Redis cache and PostgreSQL with a replica. The backbone of most of the web.',
    tags: ['Caching', 'Replication'],
    design: design(
      'Classic web app',
      [
        node('users', 'client', 'Users', X(0), Y(1), { rps: 1200, readRatio: 0.9, pattern: 'wave' }),
        node('lb', 'loadBalancer', 'Load Balancer', X(1), Y(1)),
        node('app', 'service', 'Web App', X(2), Y(1), { instances: 8 }),
        node('cache', 'cache', 'Redis', X(3), Y(0.4)),
        node('db', 'sqlDb', 'PostgreSQL', X(4), Y(1), { replicas: 1 }),
      ],
      [edge('users', 'lb'), edge('lb', 'app'), edge('app', 'cache'), edge('cache', 'db')],
    ),
  },
  {
    id: 'async-orders',
    name: 'E-commerce checkout',
    description: 'Orders are acknowledged instantly and processed by workers from a queue. Payment calls are protected by timeouts, retries and a circuit breaker.',
    tags: ['Queues', 'Resilience'],
    design: design(
      'E-commerce checkout',
      [
        node('shoppers', 'client', 'Shoppers', X(0), Y(1), { rps: 600, readRatio: 0.7, pattern: 'spiky' }),
        node('gw', 'gateway', 'API Gateway', X(1), Y(1)),
        node('api', 'service', 'Orders API', X(2), Y(1), { instances: 8 }),
        node('cache', 'cache', 'Product Cache', X(3), Y(0)),
        node('db', 'sqlDb', 'Orders DB', X(4), Y(0.6), { replicas: 1 }),
        node('q', 'queue', 'Order Queue', X(3), Y(2)),
        node('workers', 'worker', 'Fulfillment', X(4), Y(2), { instances: 6, parallelCalls: true }),
        node('pay', 'externalApi', 'Payments', X(5), Y(1.5)),
        node('mail', 'externalApi', 'Email Service', X(5), Y(2.6), { latencyMs: 300, capacity: 500 }),
      ],
      [
        edge('shoppers', 'gw'),
        edge('gw', 'api'),
        edge('api', 'cache', { filter: 'read' }),
        edge('cache', 'db'),
        edge('api', 'db', { filter: 'write' }),
        edge('api', 'q', { filter: 'write' }),
        edge('q', 'workers'),
        edge('workers', 'pay', { timeoutMs: 2000, retries: 2, circuitBreaker: true }),
        edge('workers', 'mail', { timeoutMs: 3000, retries: 1, optional: true }),
      ],
    ),
  },
  {
    id: 'media',
    name: 'Video platform',
    description: 'A CDN serves most views from the edge. Uploads go through a transcoding queue into object storage.',
    tags: ['CDN', 'Object storage', 'Queues'],
    design: design(
      'Video platform',
      [
        node('viewers', 'client', 'Viewers', X(0), Y(1), { rps: 6000, readRatio: 0.98 }),
        node('cdn', 'cdn', 'CDN', X(1), Y(1), { hitRate: 0.93 }),
        node('lb', 'loadBalancer', 'Load Balancer', X(2), Y(1)),
        node('api', 'service', 'Media API', X(3), Y(1), { instances: 4 }),
        node('s3', 'objectStore', 'Video Storage', X(4.6), Y(0.3)),
        node('meta', 'nosqlDb', 'Metadata', X(4.6), Y(1.3)),
        node('q', 'queue', 'Transcode Jobs', X(4), Y(2.3)),
        node('tx', 'worker', 'Transcoders', X(5), Y(2.3), { instances: 4, latencyMs: 400, capacity: 50 }),
      ],
      [
        edge('viewers', 'cdn'),
        edge('cdn', 'lb'),
        edge('lb', 'api'),
        edge('api', 's3', { filter: 'read' }),
        edge('api', 'meta'),
        edge('api', 'q', { filter: 'write' }),
        edge('q', 'tx'),
        edge('tx', 's3'),
      ],
    ),
  },
  {
    id: 'social-feed',
    name: 'Social feed',
    description: 'Fan-out on write: new posts are pushed into followers’ feeds by workers, so reading a feed is a single cache lookup.',
    tags: ['Fan-out', 'NoSQL', 'Caching'],
    design: design(
      'Social feed',
      [
        node('users', 'client', 'Users', X(0), Y(1), { rps: 3000, readRatio: 0.97, pattern: 'wave' }),
        node('lb', 'loadBalancer', 'Load Balancer', X(1), Y(1)),
        node('api', 'service', 'Feed API', X(2), Y(1), {
          instances: 12,
          autoscale: true,
          minInstances: 10,
          maxInstances: 40,
          targetUtilization: 0.5,
          warmupSec: 15,
        }),
        node('cache', 'cache', 'Feed Cache', X(3), Y(0.3), { hitRate: 0.92, instances: 2 }),
        node('db', 'nosqlDb', 'Cassandra', X(4.2), Y(1), { instances: 4 }),
        node('q', 'queue', 'New Posts', X(3), Y(2)),
        node('fan', 'worker', 'Fan-out Workers', X(4.2), Y(2.2), { instances: 4, capacity: 60 }),
      ],
      [
        edge('users', 'lb'),
        edge('lb', 'api'),
        edge('api', 'cache', { filter: 'read' }),
        edge('cache', 'db'),
        edge('api', 'q', { filter: 'write' }),
        edge('q', 'fan'),
        edge('fan', 'db', { calls: 3 }),
      ],
    ),
  },
  {
    id: 'serverless',
    name: 'Serverless API',
    description: 'API Gateway, functions and DynamoDB: no servers to manage, pay per request — and watch out for cold starts.',
    tags: ['Serverless', 'NoSQL'],
    design: design(
      'Serverless API',
      [
        node('users', 'client', 'Users', X(0), Y(1), { rps: 800, readRatio: 0.8, pattern: 'spiky' }),
        node('gw', 'gateway', 'API Gateway', X(1), Y(1)),
        node('fn', 'serverless', 'Functions', X(2), Y(1)),
        node('db', 'nosqlDb', 'DynamoDB', X(3), Y(1)),
      ],
      [edge('users', 'gw'), edge('gw', 'fn'), edge('fn', 'db')],
    ),
  },
  {
    id: 'microservices',
    name: 'Microservices + BFF',
    description: 'A backend-for-frontend calls three services in parallel. Recommendations are optional with a tight timeout, so they can fail without breaking the page.',
    tags: ['Microservices', 'Graceful degradation'],
    design: design(
      'Microservices',
      [
        node('users', 'client', 'Users', X(0), Y(1.2), { rps: 1200, readRatio: 0.9 }),
        node('gw', 'gateway', 'API Gateway', X(1), Y(1.2)),
        node('bff', 'service', 'Storefront BFF', X(2), Y(1.2), { instances: 6, parallelCalls: true }),
        node('catalog', 'service', 'Catalog', X(3), Y(0), { instances: 6 }),
        node('cart', 'service', 'Cart', X(3), Y(1.2), { instances: 6 }),
        node('recs', 'service', 'Recommendations', X(3), Y(2.4), { instances: 6, latencyMs: 25 }),
        node('cache', 'cache', 'Redis', X(4), Y(0)),
        node('pg', 'sqlDb', 'Catalog DB', X(5), Y(0)),
        node('carts', 'nosqlDb', 'Cart Store', X(4), Y(1.2)),
        node('ml', 'externalApi', 'ML Model API', X(4), Y(2.4), { latencyMs: 45, capacity: 3000 }),
      ],
      [
        edge('users', 'gw'),
        edge('gw', 'bff'),
        edge('bff', 'catalog'),
        edge('bff', 'cart'),
        edge('bff', 'recs', { optional: true, timeoutMs: 250, circuitBreaker: true }),
        edge('catalog', 'cache'),
        edge('cache', 'pg'),
        edge('cart', 'carts'),
        edge('recs', 'ml', { timeoutMs: 200 }),
      ],
    ),
  },
  {
    id: 'search',
    name: 'Search (CQRS)',
    description: 'Writes go to PostgreSQL and are indexed asynchronously; reads hit a dedicated search cluster. Separate read and write models.',
    tags: ['CQRS', 'Search', 'Queues'],
    design: design(
      'Search (CQRS)',
      [
        node('users', 'client', 'Users', X(0), Y(1), { rps: 2500, readRatio: 0.95 }),
        node('lb', 'loadBalancer', 'Load Balancer', X(1), Y(1)),
        node('api', 'service', 'Search API', X(2), Y(1), { instances: 12 }),
        node('es', 'search', 'Elasticsearch', X(3.2), Y(0.2), { instances: 6 }),
        node('db', 'sqlDb', 'PostgreSQL', X(3.2), Y(1.3)),
        node('q', 'queue', 'Index Updates', X(3.2), Y(2.3)),
        node('idx', 'worker', 'Indexers', X(4.3), Y(2.3)),
      ],
      [
        edge('users', 'lb'),
        edge('lb', 'api'),
        edge('api', 'es', { filter: 'read' }),
        edge('api', 'db', { filter: 'write' }),
        edge('api', 'q', { filter: 'write' }),
        edge('q', 'idx'),
        edge('idx', 'es'),
      ],
    ),
  },
];

export const DEFAULT_TEMPLATE = TEMPLATES[0];
