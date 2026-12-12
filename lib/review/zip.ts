import {crc32} from 'node:zlib'

/** Store small, already-compressed files in a deterministic ZIP32 archive. */
export function zip(files:Map<string,Uint8Array>){
  const entries:Buffer[]=[]
  const directory:Buffer[]=[]
  let offset=0
  for(const [path,bytes] of files){
    if(!/^(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.[a-z0-9]+$/.test(path))throw new Error('Unsafe archive path.')
    const name=Buffer.from(path)
    const checksum=crc32(bytes)
    const local=Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(33,12)
    local.writeUInt32LE(checksum,14)
    local.writeUInt32LE(bytes.length,18)
    local.writeUInt32LE(bytes.length,22)
    local.writeUInt16LE(name.length,26)
    const central=Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(20,4)
    central.writeUInt16LE(20,6)
    local.copy(central,10,8,30)
    central.writeUInt32LE(offset,42)
    entries.push(local,name,Buffer.from(bytes))
    directory.push(central,name)
    offset+=local.length+name.length+bytes.length
  }
  const listing=Buffer.concat(directory)
  const end=Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(listing.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...entries,listing,end])
}
