import {
  AmbientLight,
  CanvasTexture,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Shape,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three'

// 队徽原图为 200 × 200，轮廓以图像中心为原点。
function shield() {
  const shape = new Shape()
  shape.moveTo(0, 100)
  shape.bezierCurveTo(28, 100, 55, 95, 77, 84)
  shape.bezierCurveTo(96, 14, 87, -61, 0, -100)
  shape.bezierCurveTo(-87, -61, -96, 14, -77, 84)
  shape.bezierCurveTo(-55, 95, -28, 100, 0, 100)
  return shape
}

export function engrave(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const ctx = canvas.getContext('2d')!
  ctx.scale(5, 5)
  const gold = ctx.createLinearGradient(0, 0, 200, 200)
  gold.addColorStop(0, '#95622f')
  gold.addColorStop(0.45, '#ffe3a1')
  gold.addColorStop(1, '#ad742d')
  ctx.fillStyle = gold
  ctx.fillRect(0, 0, 200, 200)
  ctx.fillStyle = '#591023'
  ctx.beginPath()
  ctx.moveTo(100, 7)
  ctx.bezierCurveTo(126, 7, 150, 12, 171, 21)
  ctx.bezierCurveTo(188, 87, 177, 154, 100, 192)
  ctx.bezierCurveTo(23, 154, 12, 87, 29, 21)
  ctx.bezierCurveTo(50, 12, 74, 7, 100, 7)
  ctx.fill()
  ctx.fillStyle = gold
  ctx.textAlign = 'center'
  ctx.font = 'bold 14px Georgia'
  ctx.fillText('ARSENAL', 100, 40)
  ctx.font = 'bold 28px Georgia'
  ctx.fillText('1886', 100, 142)
  ctx.font = 'bold 8px Arial'
  ctx.fillText('NORTH LONDON', 100, 157)
  ctx.fill(new Path2D('M46 69 L159 66 V76 L111 81 L94 87 L46 85 Q38 84 38 77 Q38 70 46 69'))
  ctx.beginPath()
  ctx.arc(87, 87, 25, 0, Math.PI * 2)
  ctx.fillStyle = '#591023'
  ctx.fill()
  ctx.strokeStyle = gold
  ctx.lineWidth = 3
  ctx.stroke()
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4
    ctx.beginPath()
    ctx.moveTo(87, 87)
    ctx.lineTo(87 + 24 * Math.cos(angle), 87 + 24 * Math.sin(angle))
    ctx.stroke()
  }
  ctx.beginPath()
  ctx.arc(87, 87, 5, 0, Math.PI * 2)
  ctx.fillStyle = gold
  ctx.fill()
  // 使用原图透明度裁切背面，保证两面的轮廓吻合。
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(image, 0, 0, 200, 200)
}

export function createMedallion(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  reverse: HTMLCanvasElement,
) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return null
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  const scene = new Scene()
  const camera = new OrthographicCamera(-112, 112, 112, -112, 1, 800)
  camera.position.z = 400
  const badge = new Group()
  scene.add(badge)
  const body = new ExtrudeGeometry(shield(), {
    depth: 10,
    bevelThickness: 2,
    bevelSize: 1.4,
    bevelSegments: 4,
    curveSegments: 48,
  })
  body.translate(0, 0, -5)
  const metal = new MeshStandardMaterial({ color: 0xc99a50, roughness: 0.32, metalness: 0.54 })
  badge.add(new Mesh(body, metal))
  const plane = new PlaneGeometry(200, 200)
  // 使用原图像素尺寸，避免隐藏的备用图片布局尺寸为零时上传空纹理。
  const front = document.createElement('canvas')
  front.width = image.naturalWidth
  front.height = image.naturalHeight
  front.getContext('2d')!.drawImage(image, 0, 0)
  const faces = [front, reverse].map((source, index) => {
    const map = new CanvasTexture(source)
    map.colorSpace = SRGBColorSpace
    const material = new MeshBasicMaterial({ map, alphaTest: 0.15 })
    const face = new Mesh(plane, material)
    face.position.z = index ? -7.1 : 7.1
    face.rotation.y = index ? Math.PI : 0
    badge.add(face)
    return material
  })
  const key = new DirectionalLight(0xffebbf, 3.6)
  key.position.set(-3, 5, 4)
  const rim = new DirectionalLight(0xff7351, 4)
  rim.position.set(5, 1, -3)
  scene.add(new AmbientLight(0xfff2dc, 1.3), key, rim)
  return {
    resize(size: number) {
      renderer.setSize(size, size, false)
    },
    render(yaw: number, pitch: number, cool: boolean) {
      badge.rotation.set(pitch, yaw, 0, 'YXZ')
      rim.color.set(cool ? 0x60ccff : 0xff7351)
      key.color.set(cool ? 0xdadfff : 0xffebbf)
      renderer.render(scene, camera)
    },
    dispose() {
      body.dispose()
      plane.dispose()
      metal.dispose()
      for (const face of faces) {
        face.map?.dispose()
        face.dispose()
      }
      renderer.dispose()
    },
  }
}
