// Three.js r187 - Node System

// directives


// system
var<private> instanceIndex : u32;

// locals


// structs

struct IntersectionResult {
	indices : vec4u,
	normal : vec3f,
	didHit : bool,
	barycoord : vec3f,
	objectIndex : u32,
	side : f32,
	dist : f32
};

struct Ray {
	origin : vec3f,
	direction : vec3f,
	maxDist : f32
};

struct BVHBoundingBox {
	min : array<f32, 3>,
	max : array<f32, 3>
};

struct BVHNode {
	leftBounds : BVHBoundingBox,
	rightBounds : BVHBoundingBox,
	rightChildOrTriangleOffset : u32,
	splitAxisOrTriangleCount : u32,
	_alignment0 : u32,
	_alignment1 : u32
};

struct ObjectRecord {
	matrixWorld : mat4x4f,
	inverseMatrixWorld : mat4x4f,
	visible : u32,
	indexOffset : u32,
	attributesOffset : u32,
	_alignment0 : u32
};


// uniforms
@binding( 9 ) @group( 0 ) var nodeUniform20_sampler : sampler;
@binding( 10 ) @group( 0 ) var nodeUniform20 : texture_cube<f32>;

struct bvh_objectsStruct {
	value : array< ObjectRecord >
};
@binding( 1 ) @group( 0 )
var<storage, read> bvh_objects : bvh_objectsStruct;

struct bvh_nodesStruct {
	value : array< BVHNode >
};
@binding( 2 ) @group( 0 )
var<storage, read> bvh_nodes : bvh_nodesStruct;

struct bvh_geometryStruct {
	value : array< u32 >
};
@binding( 3 ) @group( 0 )
var<storage, read> bvh_geometry : bvh_geometryStruct;

struct nodeUniform15Struct {
	value : array< vec4<f32> >
};
@binding( 4 ) @group( 0 )
var<storage, read> nodeUniform15 : nodeUniform15Struct;

struct nodeUniform16Struct {
	value : array< vec4<f32> >
};
@binding( 5 ) @group( 0 )
var<storage, read> nodeUniform16 : nodeUniform16Struct;

struct nodeUniform17Struct {
	value : array< vec4<f32> >
};
@binding( 6 ) @group( 0 )
var<storage, read> nodeUniform17 : nodeUniform17Struct;

struct nodeUniform18Struct {
	value : array< vec4<f32> >
};
@binding( 7 ) @group( 0 )
var<storage, read> nodeUniform18 : nodeUniform18Struct;

struct nodeUniform19Struct {
	value : array< vec4<f32> >
};
@binding( 8 ) @group( 0 )
var<storage, read_write> nodeUniform19 : nodeUniform19Struct;

struct objectStruct {
	nodeUniform0 : vec3<f32>,
	nodeUniform1 : u32,
	nodeUniform2 : u32,
	nodeUniform3 : vec3<f32>,
	nodeUniform4 : vec3<f32>,
	nodeUniform5 : vec3<f32>,
	nodeUniform6 : vec3<f32>,
	nodeUniform7 : mat3x3<f32>,
	nodeUniform8 : vec3<f32>,
	nodeUniform9 : vec3<f32>,
	nodeUniform10 : u32,
	nodeUniform11 : vec3<f32>,
	nodeUniform21 : mat3x3<f32>,
	nodeUniform22 : f32,
	nodeUniform23 : f32,
	nodeUniform24 : u32
};
@binding( 0 ) @group( 0 )
var<uniform> object : objectStruct;

// vars
var<private> bvh_rayScalar : f32;
var<private> bvh_rayScalarAnyHit : f32;
var<private> nodeVar0 : vec4<f32>;
var<private> nodeVar1 : vec4<f32>;
var<private> nodeVar2 : vec4<f32>;

// codes
fn ddgi_raySlot( index: u32, probes: u32, rayCount: u32, baseRays: u32 ) -> vec2u {
    let own = probes * baseRays;
    if ( index < own ) {
      return vec2u( index / baseRays, index % baseRays );
    }
    let extra = rayCount - baseRays;
    return vec2u( ( index - own ) / extra, baseRays + ( index - own ) % extra );
  }
fn ddgi_probeRays( probe: u32, origin: vec3f, spacing: vec3f, countsF: vec3f, fastMin: vec3f, fastMax: vec3f, rayCount: u32, baseRays: u32 ) -> u32 {
    let counts = vec3u( countsF );
    let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
    let at = origin + vec3f( cell ) * spacing;
    let inside = all( at >= fastMin ) && all( at <= fastMax );
    return select( baseRays, rayCount, inside );
  }
fn ddgi_rayDirection( ray: u32, rayCount: u32, rotation: mat3x3f ) -> vec3f {
    return normalize( rotation * ddgi_fibonacci( ray, rayCount ) );
  }
fn ddgi_fibonacci( i: u32, n: u32 ) -> vec3f {
    let phi = 6.283185307179586 * fract( f32( i ) * 0.6180339887498949 );
    let cosTheta = 1.0 - ( 2.0 * f32( i ) + 1.0 ) / f32( n );
    let sinTheta = sqrt( clamp( 1.0 - cosTheta * cosTheta, 0.0, 1.0 ) );
    return vec3f( cos( phi ) * sinTheta, sin( phi ) * sinTheta, cosTheta );
  }
fn ddgi_trace( probe: u32, direction: vec3f, origin: vec3f, spacing: vec3f, countsF: vec3f, toSun: vec3f, sunRadiance: vec3f, lampCount: u32, roomSky: vec3f ) -> vec4f {
      let counts = vec3u( countsF );
      let cell = vec3u( probe % counts.x, ( probe / counts.x ) % counts.y, probe / ( counts.x * counts.y ) );
      let start = origin + vec3f( cell ) * spacing;
      var hit: IntersectionResult;
      bvh_RaycastFirstHit( Ray( start, direction, 0.0 ), &hit );
      if ( !hit.didHit ) {
        return vec4f( 0.0, 0.0, 0.0, 1e+27 );
      }
      let surface = nodeUniform15.value[ hit.objectIndex ];
      var front = hit.side > 0.0;
      if ( surface.w > 1.5 ) {
        front = !front;
      } else if ( surface.w > 0.5 ) {
        front = true;
      }
      if ( !front ) {
        return vec4f( 0.0, 0.0, 0.0, -0.2 * hit.dist );
      }
      let point = start + direction * hit.dist;
      let normal = hit.normal;
      var direct = vec3f( 0.0 );
      let facing = dot( normal, toSun );
      if ( facing > 0.0 && max( sunRadiance.x, max( sunRadiance.y, sunRadiance.z ) ) > 0.0 ) {
        if ( !bvh_RaycastAnyHit( Ray( point + normal * 0.02, toSun, 0.0 ) ) ) {
          direct = sunRadiance * facing;
        }
      }
      direct += ddgi_lampLight( point, normal, lampCount );
      let sky = ddgi_skyFor( ddgi_fetchDistance( probe, vec2u( 1u ) ).z, roomSky );
      let bounce = ddgi_volumeIrradiance( point, normal, -direction, origin, spacing, countsF, roomSky, sky );
      let light = surface.xyz * ( direct / 3.141592653589793 + bounce.xyz );
      let share = clamp( bounce.w / max( dot( bounce.xyz, vec3f( 0.2126, 0.7152, 0.0722 ) ), 1e-8 ), 0.0, 1.0 );
      let open = dot( surface.xyz * bounce.xyz * ddgi_skyShare( share ), vec3f( 0.2126, 0.7152, 0.0722 ) );
      let fromSky = clamp( open / max( dot( light, vec3f( 0.2126, 0.7152, 0.0722 ) ), 1e-8 ), 0.0, 1.0 );
      return vec4f( light, ddgi_packHit( hit.dist, fromSky ) );
    }
fn bvh_RaycastFirstHit( shape: Ray, result: ptr<function, IntersectionResult> ) -> bool {

			

			var didHit = false;

			var isTLAS = true;
			var pointer: i32 = 0;
			var stack: array<u32, 60u>;
			stack[ 0 ] = 0u;

			var blasDidHit: bool = false;
			var objectIndex: u32 = 0;
			var indexOffset: u32 = 0;
			var attributesOffset: u32 = 0;
			var localShape: Ray = shape;

						var tlasReset: i32 = 0;

			loop {

												if ( ! isTLAS && tlasReset == pointer ) {

					if ( blasDidHit ) {

						blasDidHit = false;
						didHit = true;
						transformResult( result, objectIndex );

					}

					resetRayScalar( objectIndex );

					objectIndex = 0;
					isTLAS = true;
					localShape = shape;

				}

								if ( pointer < 0 || pointer >= i32( 60u ) ) {

					break;

				}

								let nodeIndex = stack[ pointer ];
				let node = bvh_nodes.value[ nodeIndex ];
				pointer = pointer - 1;

				let infoX = node.splitAxisOrTriangleCount;
				let infoY = node.rightChildOrTriangleOffset;
				let isLeaf = ( infoX & 0xffff0000u ) != 0u;

				if ( isLeaf ) {

					if ( isTLAS ) {

																								objectIndex = infoX & 0x00ffffffu;

						let objectRecord = bvh_objects.value[ objectIndex ];
						if ( objectRecord.visible != 0u ) {

																					var enterObject = true;
							localShape = shape;
							enterObject = transformRay( &localShape, objectIndex );

							if ( enterObject ) {

								tlasReset = pointer;
								isTLAS = false;
								blasDidHit = false;

																indexOffset = objectRecord.indexOffset;
								attributesOffset = objectRecord.attributesOffset;

								pointer = pointer + 1;
								stack[ pointer ] = infoY;

							}

						}

					} else {

						let count = infoX & 0x0000ffffu;
						let offset = infoY;
												let rangeResult = u32( intersectRange( localShape, offset, count, indexOffset, attributesOffset, result ) );
						blasDidHit = rangeResult != 0u || blasDidHit;
						if ( rangeResult == 3u ) {

							transformResult( result, objectIndex );
							resetRayScalar( objectIndex );
							return true;

						}

					}

				} else {

										let leftIndex = nodeIndex + 1u;
					let splitAxis = infoX & 0x0000ffffu;
					let rightIndex = nodeIndex + infoY;
					let hitLeft = rayIntersectsBounds( localShape, node.leftBounds, result ) != 0u;
					let hitRight = rayIntersectsBounds( localShape, node.rightBounds, result ) != 0u;

					var c1 = rightIndex;
					var c2 = leftIndex;
					var hit1 = hitRight;
					var hit2 = hitLeft;
					
			let leftToRight = getBoundsOrder( localShape, splitAxis, node );
			c1 = select( rightIndex, leftIndex, leftToRight );
			c2 = select( leftIndex, rightIndex, leftToRight );
			hit1 = select( hitRight, hitLeft, leftToRight );
			hit2 = select( hitLeft, hitRight, leftToRight );
		

					if ( hit2 ) {

						pointer = pointer + 1;
						stack[ pointer ] = c2;

					}

					if ( hit1 ) {

						pointer = pointer + 1;
						stack[ pointer ] = c1;

					}

				}

			}

			return didHit;

		}
fn transformResult( hit: ptr<function, IntersectionResult>, objectIndex: u32 )  {

				let toLocal = bvh_objects.value[ objectIndex ].inverseMatrixWorld;
				hit.normal = normalize( ( transpose( toLocal ) * vec4f( hit.normal, 0.0 ) ).xyz );
				hit.objectIndex = objectIndex;

			}
fn resetRayScalar( objectIndex: u32 )  {

				bvh_rayScalar = 1.0;

			}
fn transformRay( ray: ptr<function, Ray>, objectIndex: u32 ) -> bool {

				let toLocal = bvh_objects.value[ objectIndex ].inverseMatrixWorld;
				ray.origin = ( toLocal * vec4f( ray.origin, 1.0 ) ).xyz;
				ray.direction = ( toLocal * vec4f( ray.direction, 0.0 ) ).xyz;

				let len = length( ray.direction );
				ray.direction /= len;
				bvh_rayScalar = 1.0 / len;
				return true;

			}
fn intersectRange( ray: Ray, offset: u32, count: u32, indexOffset: u32, attributesOffset: u32, result: ptr<function, IntersectionResult> ) -> bool {

				var didHit = false;
				for ( var ti = offset; ti < offset + count; ti = ti + 1u ) {

					let indices = bvh_getTriangleIndices( ti, indexOffset );
					let a = bvh_getVertexPosition( indices.x, attributesOffset );
					let b = bvh_getVertexPosition( indices.y, attributesOffset );
					let c = bvh_getVertexPosition( indices.z, attributesOffset );

					var triResult = intersectRayTriangle( ray, a, b, c, 0.0 );
					triResult.dist *= bvh_rayScalar;
					if ( triResult.didHit && ( ray.maxDist <= 0.0 || triResult.dist < ray.maxDist ) && ( ! result.didHit || triResult.dist < result.dist ) ) {

						result.didHit = true;
						result.dist = triResult.dist;
						result.normal = triResult.normal;
						result.side = triResult.side;
						result.barycoord = triResult.barycoord;
						result.indices = vec4u( indices, ti );

						didHit = true;

					}

				}

				return didHit;

			}
fn bvh_getTriangleIndices( triIndex: u32, indexOffset: u32 ) -> vec3u {

			let base = indexOffset + triIndex * 3u;
			return vec3u(
				bvh_geometry.value[ base ],
				bvh_geometry.value[ base + 1u ],
				bvh_geometry.value[ base + 2u ],
			);

		}
fn bvh_getVertexPosition( index: u32, attributesOffset: u32 ) -> vec3f {

			let base = attributesOffset + index * 4u;
			return bitcast<vec3f>( vec3u(
				bvh_geometry.value[ base + 0u ],
				bvh_geometry.value[ base + 1u ],
				bvh_geometry.value[ base + 2u ],
			) );

		}
fn intersectRayTriangle( ray: Ray, a: vec3f, b: vec3f, c: vec3f, threshold: f32 ) -> IntersectionResult {

		const DET_EPSILON = 1e-15;

		var result: IntersectionResult;
		result.didHit = false;

		let edge1 = b - a;
		let edge2 = c - a;
		let n = cross( edge1, edge2 );

		let det = - dot( ray.direction, n );
		if ( abs( det ) < DET_EPSILON ) {

			return result;

		}

		let invdet = 1.0 / det;

		let AO = ray.origin - a;
		let DAO = cross( AO, ray.direction );

		let u = dot( edge2, DAO ) * invdet;
		if ( u < 0.0 || u > 1.0 ) {

			return result;

		}

		let v = - dot( edge1, DAO ) * invdet;
		if ( v < 0.0 || u + v > 1.0 ) {

			return result;

		}

		let t = dot( AO, n ) * invdet;
		let w = 1.0 - u - v;
		if ( t < threshold ) {

			return result;

		}

		result.didHit = true;
		result.barycoord = vec3f( w, u, v );
		result.dist = t;
		result.side = sign( det );
		result.normal = result.side * normalize( n );

		return result;

	}
fn rayIntersectsBounds( ray: Ray, bounds: BVHBoundingBox, result: ptr<function, IntersectionResult> ) -> u32 {

				let dist = bvh_rayBoundsDistance( ray, bounds ) * bvh_rayScalar;
				if ( dist < 0.0 ) {

					return 0u;

				} else if ( ray.maxDist > 0.0 && dist >= ray.maxDist ) {

					return 0u;

				} else if ( result.didHit && dist >= result.dist ) {

					return 0u;

				} else {

					return 1u;

				}

			}
fn bvh_rayBoundsDistance( ray: Ray, bounds: BVHBoundingBox ) -> f32 {

		let boundsMin = vec3( bounds.min[0], bounds.min[1], bounds.min[2] );
		let boundsMax = vec3( bounds.max[0], bounds.max[1], bounds.max[2] );

				let parallel = ray.direction == vec3f( 0.0 );
		if ( any( parallel & ( ( ray.origin < boundsMin ) | ( ray.origin > boundsMax ) ) ) ) {

			return - 1.0;

		}

		let invDir = 1.0 / select( ray.direction, vec3f( 1.0 ), parallel );
		let tMinPlane = ( boundsMin - ray.origin ) * invDir;
		let tMaxPlane = ( boundsMax - ray.origin ) * invDir;

				const FLT_MAX = 3.402823e38;
		let tMinHit = select( min( tMinPlane, tMaxPlane ), vec3f( - FLT_MAX ), parallel );
		let tMaxHit = select( max( tMinPlane, tMaxPlane ), vec3f( FLT_MAX ), parallel );

		let t0 = max( max( tMinHit.x, tMinHit.y ), tMinHit.z );
		let t1 = min( min( tMaxHit.x, tMaxHit.y ), tMaxHit.z );

		let dist = max( t0, 0.0 );
		return select( dist, - 1.0, t1 < dist );

	}
fn getBoundsOrder( ray: Ray, splitAxis: u32, node: BVHNode ) -> bool {

				return ray.direction[ splitAxis ] >= 0.0;

			}
fn bvh_RaycastAnyHit( shape: Ray,  ) -> bool {

			

			var didHit = false;

			var isTLAS = true;
			var pointer: i32 = 0;
			var stack: array<u32, 60u>;
			stack[ 0 ] = 0u;

			var blasDidHit: bool = false;
			var objectIndex: u32 = 0;
			var indexOffset: u32 = 0;
			var attributesOffset: u32 = 0;
			var localShape: Ray = shape;

						var tlasReset: i32 = 0;

			loop {

												if ( ! isTLAS && tlasReset == pointer ) {

					if ( blasDidHit ) {

						blasDidHit = false;
						didHit = true;
						

					}

					resetRayScalarAnyHit( objectIndex );

					objectIndex = 0;
					isTLAS = true;
					localShape = shape;

				}

								if ( pointer < 0 || pointer >= i32( 60u ) ) {

					break;

				}

								let nodeIndex = stack[ pointer ];
				let node = bvh_nodes.value[ nodeIndex ];
				pointer = pointer - 1;

				let infoX = node.splitAxisOrTriangleCount;
				let infoY = node.rightChildOrTriangleOffset;
				let isLeaf = ( infoX & 0xffff0000u ) != 0u;

				if ( isLeaf ) {

					if ( isTLAS ) {

																								objectIndex = infoX & 0x00ffffffu;

						let objectRecord = bvh_objects.value[ objectIndex ];
						if ( objectRecord.visible != 0u ) {

																					var enterObject = true;
							localShape = shape;
							enterObject = transformRayAnyHit( &localShape, objectIndex );

							if ( enterObject ) {

								tlasReset = pointer;
								isTLAS = false;
								blasDidHit = false;

																indexOffset = objectRecord.indexOffset;
								attributesOffset = objectRecord.attributesOffset;

								pointer = pointer + 1;
								stack[ pointer ] = infoY;

							}

						}

					} else {

						let count = infoX & 0x0000ffffu;
						let offset = infoY;
												let rangeResult = u32( intersectRangeAnyHit( localShape, offset, count, indexOffset, attributesOffset,  ) );
						blasDidHit = rangeResult != 0u || blasDidHit;
						if ( rangeResult == 3u ) {

							
							resetRayScalarAnyHit( objectIndex );
							return true;

						}

					}

				} else {

										let leftIndex = nodeIndex + 1u;
					let splitAxis = infoX & 0x0000ffffu;
					let rightIndex = nodeIndex + infoY;
					let hitLeft = rayIntersectsBoundsAnyHit( localShape, node.leftBounds,  ) != 0u;
					let hitRight = rayIntersectsBoundsAnyHit( localShape, node.rightBounds,  ) != 0u;

					var c1 = rightIndex;
					var c2 = leftIndex;
					var hit1 = hitRight;
					var hit2 = hitLeft;
					

					if ( hit2 ) {

						pointer = pointer + 1;
						stack[ pointer ] = c2;

					}

					if ( hit1 ) {

						pointer = pointer + 1;
						stack[ pointer ] = c1;

					}

				}

			}

			return didHit;

		}
fn resetRayScalarAnyHit( objectIndex: u32 )  {

				bvh_rayScalarAnyHit = 1.0;

			}
fn transformRayAnyHit( ray: ptr<function, Ray>, objectIndex: u32 ) -> bool {

				let toLocal = bvh_objects.value[ objectIndex ].inverseMatrixWorld;
				ray.origin = ( toLocal * vec4f( ray.origin, 1.0 ) ).xyz;
				ray.direction = ( toLocal * vec4f( ray.direction, 0.0 ) ).xyz;

				let len = length( ray.direction );
				ray.direction /= len;
				bvh_rayScalarAnyHit = 1.0 / len;
				return true;

			}
fn intersectRangeAnyHit( ray: Ray, offset: u32, count: u32, indexOffset: u32, attributesOffset: u32 ) -> u32 {

				for ( var ti = offset; ti < offset + count; ti = ti + 1u ) {

					let indices = bvh_getTriangleIndices( ti, indexOffset );
					let a = bvh_getVertexPosition( indices.x, attributesOffset );
					let b = bvh_getVertexPosition( indices.y, attributesOffset );
					let c = bvh_getVertexPosition( indices.z, attributesOffset );

					let triResult = intersectRayTriangle( ray, a, b, c, 0.0 );
					if ( triResult.didHit && ( ray.maxDist <= 0.0 || triResult.dist * bvh_rayScalarAnyHit < ray.maxDist ) ) {

						return 3u;

					}

				}

				return 0u;

			}
fn rayIntersectsBoundsAnyHit( ray: Ray, bounds: BVHBoundingBox ) -> u32 {

				let dist = bvh_rayBoundsDistance( ray, bounds ) * bvh_rayScalarAnyHit;
				return u32( dist >= 0.0 && ( ray.maxDist <= 0.0 || dist < ray.maxDist ) );

			}
fn ddgi_lampLight( point: vec3f, normal: vec3f, lampCount: u32 ) -> vec3f {
      var light = vec3f( 0.0 );
      for ( var i = 0u; i < lampCount; i = i + 1u ) {
        let place = nodeUniform16.value[ 2u * i ];
        let colour = nodeUniform16.value[ 2u * i + 1u ];
        let toLamp = place.xyz - point;
        let d = length( toLamp );
        if ( d < 1e-4 || max( colour.x, max( colour.y, colour.z ) ) <= 0.0 ) {
          continue;
        }
        let l = toLamp / d;
        let nl = dot( normal, l );
        if ( nl <= 0.0 ) {
          continue;
        }
        var falloff = 1.0 / max( pow( d, colour.w ), 0.01 );
        if ( place.w > 0.0 ) {
          let edge = clamp( 1.0 - pow( d / place.w, 4.0 ), 0.0, 1.0 );
          falloff = falloff * edge * edge;
        }
                if ( falloff * nl * max( colour.x, max( colour.y, colour.z ) ) < 0.001 ) {
          continue;
        }
        let reach = d - 0.3;
        if ( reach > 0.02 && bvh_RaycastAnyHit( Ray( point + normal * 0.02, l, reach ) ) ) {
          continue;
        }
        light += colour.xyz * ( nl * falloff );
      }
      return light;
    }
fn ddgi_skyFor( inRoom: f32, roomSky: vec3f ) -> vec3f {
    return mix( vec3f( 1.0 ), roomSky, smoothstep( 0.25, 0.75, inRoom ) );
  }
fn ddgi_fetchDistance( probe: u32, texel: vec2u ) -> vec4f {
      let at = ddgi_tileOrigin( probe, 18u ) + ddgi_texelSource( texel, 16u );
      return nodeUniform17.value[ at.y * 1152u + at.x ];
    }
fn ddgi_tileOrigin( probe: u32, tile: u32 ) -> vec2u {
    return vec2u( probe % 64u, probe / 64u ) * tile;
  }
fn ddgi_texelSource( texel: vec2u, n: u32 ) -> vec2u {
    let edge = n + 1u;
    let onRow = texel.y == 0u || texel.y == edge;
    let onColumn = texel.x == 0u || texel.x == edge;
    if ( onRow && onColumn ) {
      return vec2u( select( n, 1u, texel.x == edge ), select( n, 1u, texel.y == edge ) );
    }
    if ( onRow ) {
      return vec2u( edge - texel.x, select( n, 1u, texel.y == 0u ) );
    }
    if ( onColumn ) {
      return vec2u( select( n, 1u, texel.x == 0u ), edge - texel.y );
    }
    return texel;
  }
fn ddgi_volumeIrradiance( p: vec3f, n: vec3f, toViewer: vec3f, origin: vec3f, spacing: vec3f, countsF: vec3f, roomSky: vec3f, sky: vec3f ) -> vec4f {
      let minSpacing = min( spacing.x, min( spacing.y, spacing.z ) );
      let biased = p + ( n * 0.2 + toViewer * 0.8 ) * ( 0.75 * minSpacing * 0.3 );
      let last = countsF - vec3f( 1.0 );
      let rel = ( biased - origin ) / spacing;
      let base = clamp( floor( rel ), vec3f( 0.0 ), last );
      let alpha = clamp( rel - base, vec3f( 0.0 ), vec3f( 1.0 ) );
      let counts = vec3u( countsF );
      var sum = vec4f( 0.0 );
      var rooms = vec4f( 0.0 );
      var total = 0.0;
      for ( var i = 0u; i < 8u; i = i + 1u ) {
        let offset = vec3f( f32( i & 1u ), f32( ( i >> 1u ) & 1u ), f32( ( i >> 2u ) & 1u ) );
        let cell = min( base + offset, last );
        let c = vec3u( cell );
        let probe = c.x + counts.x * ( c.y + counts.y * c.z );
        let probePosition = origin + cell * spacing;
        let toProbe = probePosition - p;
        let toProbeLength = length( toProbe );
        let dirToProbe = select( n, toProbe / max( toProbeLength, 1e-5 ), toProbeLength > 1e-5 );
        let facing = ( dot( dirToProbe, n ) + 1.0 ) * 0.5;
        var weight = facing * facing + 0.2;
        let fromProbe = biased - probePosition;
        let distance = length( fromProbe );
        let moments = ddgi_sampleDistance( probe, fromProbe / max( distance, 1e-5 ) ).xyz;
        var visibility = 1.0;
        if ( distance > moments.x ) {
          let variance = abs( moments.x * moments.x - moments.y );
          let past = distance - moments.x;
          let bound = variance / max( variance + past * past, 1e-8 );
          visibility = max( bound * bound * bound, 0.0 );
        }
        weight = weight * max( 0.05, visibility );
        weight = max( 1e-6, weight );
        if ( weight < 0.2 ) {
          weight = weight * weight * weight / ( 0.2 * 0.2 );
        }
        let trilinear = max( vec3f( 0.001 ), mix( vec3f( 1.0 ) - alpha, alpha, offset ) );
        weight = weight * trilinear.x * trilinear.y * trilinear.z;
        let light = weight * ddgi_sampleIrradiance( probe, n );
        sum += light;
        rooms += moments.z * light;
        total += weight;
      }
      return ddgi_underSky( sum, rooms, sky, roomSky ) / max( total, 1e-6 );
    }
fn ddgi_sampleDistance( probe: u32, direction: vec3f ) -> vec4f {
      let f = ( ddgi_octEncode( direction ) * 0.5 + 0.5 ) * 16.0 + 0.5;
      let i = vec2u( floor( f ) );
      let t = fract( f );
      let a = ddgi_fetchDistance( probe, i );
      let b = ddgi_fetchDistance( probe, i + vec2u( 1u, 0u ) );
      let c = ddgi_fetchDistance( probe, i + vec2u( 0u, 1u ) );
      let d = ddgi_fetchDistance( probe, i + vec2u( 1u, 1u ) );
      return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
    }
fn ddgi_octEncode( v: vec3f ) -> vec2f {
    let l1 = max( abs( v.x ) + abs( v.y ) + abs( v.z ), 1e-8 );
    let r = v.xy / l1;
    if ( v.z >= 0.0 ) {
      return r;
    }
    return ( vec2f( 1.0 ) - abs( r.yx ) ) * ddgi_signNotZero( r );
  }
fn ddgi_signNotZero( v: vec2f ) -> vec2f {
    return select( vec2f( -1.0 ), vec2f( 1.0 ), v >= vec2f( 0.0 ) );
  }
fn ddgi_sampleIrradiance( probe: u32, direction: vec3f ) -> vec4f {
      let f = ( ddgi_octEncode( direction ) * 0.5 + 0.5 ) * 8.0 + 0.5;
      let i = vec2u( floor( f ) );
      let t = fract( f );
      let a = ddgi_fetchIrradiance( probe, i );
      let b = ddgi_fetchIrradiance( probe, i + vec2u( 1u, 0u ) );
      let c = ddgi_fetchIrradiance( probe, i + vec2u( 0u, 1u ) );
      let d = ddgi_fetchIrradiance( probe, i + vec2u( 1u, 1u ) );
      return mix( mix( a, b, t.x ), mix( c, d, t.x ), t.y );
    }
fn ddgi_fetchIrradiance( probe: u32, texel: vec2u ) -> vec4f {
      let at = ddgi_tileOrigin( probe, 10u ) + ddgi_texelSource( texel, 8u );
      return nodeUniform18.value[ at.y * 640u + at.x ];
    }
fn ddgi_underSky( all: vec4f, rooms: vec4f, sky: vec3f, roomSky: vec3f ) -> vec4f {
    return ddgi_withSky( rooms, sky / roomSky ) + ddgi_withSky( all - rooms, sky );
  }
fn ddgi_withSky( light: vec4f, times: vec3f ) -> vec4f {
    let open = light.xyz * ddgi_skyShare( clamp( light.w / max( dot( light.xyz, vec3f( 0.2126, 0.7152, 0.0722 ) ), 1e-8 ), 0.0, 1.0 ) );
    let before = max( dot( open, vec3f( 0.2126, 0.7152, 0.0722 ) ), 1e-8 );
    return vec4f( light.xyz + open * ( times - 1.0 ), light.w * dot( open * times, vec3f( 0.2126, 0.7152, 0.0722 ) ) / before );
  }
fn ddgi_skyShare( share: f32 ) -> vec3f {
    let sky = share * vec3f( 0.5, 1.2, 5 );
    return sky / ( sky + vec3f( 1.0 - share ) );
  }
fn ddgi_packHit( distance: f32, fromSky: f32 ) -> f32 {
    return floor( distance * 256.0 + 0.5 ) + 0.99 * fromSky;
  }


@compute @workgroup_size( 64, 1, 1 )
fn main( @builtin( global_invocation_id ) globalId : vec3<u32>,
	@builtin( workgroup_id ) workgroupId : vec3<u32>,
	@builtin( local_invocation_id ) localId : vec3<u32>,
	@builtin( num_workgroups ) numWorkgroups : vec3<u32> ) {

	// local vars
	

	// system
	instanceIndex = globalId.x
		+ globalId.y * ( 64 * numWorkgroups.x )
		+ globalId.z * ( 64 * numWorkgroups.x ) * ( 1 * numWorkgroups.y );

	// flow
	// code

	if ( instanceIndex >= object.nodeUniform24 ) { return; }

	let nodeConst0 = ddgi_raySlot( instanceIndex, u32( ( ( object.nodeUniform0.x * object.nodeUniform0.y ) * object.nodeUniform0.z ) ), object.nodeUniform1, object.nodeUniform2 );
	let nodeConst1 = ddgi_probeRays( nodeConst0.x, object.nodeUniform3, object.nodeUniform4, object.nodeUniform0, object.nodeUniform5, object.nodeUniform6, object.nodeUniform1, object.nodeUniform2 );

	if ( ( nodeConst0.y < nodeConst1 ) ) {

		let nodeConst2 = ddgi_rayDirection( nodeConst0.y, nodeConst1, object.nodeUniform7 );
		bvh_rayScalar = 1.0;
		bvh_rayScalarAnyHit = 1.0;
		nodeVar0 = ddgi_trace( nodeConst0.x, nodeConst2, object.nodeUniform3, object.nodeUniform4, object.nodeUniform0, object.nodeUniform8, object.nodeUniform9, object.nodeUniform10, object.nodeUniform11 );

		if ( ( nodeVar0.w > 1e26 ) ) {

			let nodeConst3 = ( object.nodeUniform21 * nodeConst2 );
			nodeVar2 = textureSampleLevel( nodeUniform20, nodeUniform20_sampler, vec3<f32>( ( - nodeConst3.x ), nodeConst3.yz ), object.nodeUniform22 );
			nodeVar1 = vec4<f32>( ( nodeVar2.xyz * vec3<f32>( object.nodeUniform23 ) ), nodeVar0.w );

		} else {

			nodeVar1 = nodeVar0;

		}

		nodeUniform19.value[ ( ( nodeConst0.x * object.nodeUniform1 ) + nodeConst0.y ) ] = nodeVar1;
		

	}


	

}
