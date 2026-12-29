// Handles that stand close together (SPEC v55 rule 32): where two of one object's would come within CROWD_PX of each other on
// screen, the lower in rank is left out, neither drawn nor caught, until the camera comes nearer. Worked out each frame.
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Vector3, type Camera, type Object3D } from 'three'

/** two handles nearer each other than this on screen are too close to tell apart */
export const CROWD_PX = 40
/** v57: the rank of a handle that never waits: what stood there before the others came (SPEC v57 rule 16) goes for none of them */
export const ALWAYS = Infinity

interface Member {
  /** the higher stays */
  rank: number
  /** what is hidden, and the mesh that takes the pointer, whose middle is where the handle stands */
  group: Object3D
  hit: Object3D
  /** held: it stays whatever stands near, and the others go while the object changes under it */
  held: boolean
  x: number
  y: number
}

const middle = new Vector3()

export class HandleCrowd {
  private readonly members: Member[] = []

  /** Joins it; of the same rank the first to come goes first. Returns the way out. */
  add(member: Member): () => void {
    const before = this.members.findIndex((other) => other.rank < member.rank)
    this.members.splice(before < 0 ? this.members.length : before, 0, member)
    return () => void this.members.splice(this.members.indexOf(member), 1)
  }

  /** Shows those that have room, the highest first. Allocates nothing. */
  thin(camera: Camera, width: number, height: number): void {
    const { members } = this
    let anyHeld = false
    for (let i = 0; i < members.length; i++) anyHeld ||= members[i].held
    for (let i = 0; i < members.length; i++) {
      const one = members[i]
      one.hit.getWorldPosition(middle).applyMatrix4(camera.matrixWorldInverse)
      // Behind the camera nothing is on screen: it takes no other's room.
      const behind = middle.z >= 0
      middle.applyMatrix4(camera.projectionMatrix)
      one.x = behind ? Infinity : (middle.x * width) / 2
      one.y = behind ? Infinity : (middle.y * height) / 2
      let room = !anyHeld
      for (let k = 0; room && one.rank < ALWAYS && k < i; k++) {
        const other = members[k]
        room = !(other.group.visible && Math.hypot(one.x - other.x, one.y - other.y) < CROWD_PX)
      }
      one.group.visible = one.held || room
    }
  }
}

/** A crowd thinned every frame, for the handles of one object. */
export function useHandleCrowd(): HandleCrowd {
  const [crowd] = useState(() => new HandleCrowd())
  useFrame(({ camera, size }) => crowd.thin(camera, size.width, size.height))
  return crowd
}

/** Puts a handle into its object's crowd, when it has one. */
export function useInCrowd(crowd: HandleCrowd | undefined, rank: number, group: RefObject<Object3D | null>, hit: RefObject<Object3D | null>, held: boolean): void {
  const member = useRef<Member | null>(null)
  useEffect(() => {
    if (!crowd || !group.current || !hit.current) return
    const own: Member = { rank, group: group.current, hit: hit.current, held: false, x: 0, y: 0 }
    member.current = own
    return crowd.add(own)
  }, [crowd, rank, group, hit])
  useEffect(() => {
    if (member.current) member.current.held = held
  }, [held])
}
