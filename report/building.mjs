export const multi = `plan "B" {
  level 1 "Lower" {
    room id=a at (0,0) size 4000x3000 label "A" floor timber
    wall partition thickness 200 status demolish { (0,900) (4000,900) }
  }
  level 2 "Upper" {
    room id=b at (0,0) size 3000x2000 label "B"
    wall exterior thickness 150 { (0,0) (3000,0) }
  }
}`;
