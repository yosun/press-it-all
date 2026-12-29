extends Control

# This diagram maps the recorded gap to the available screen height. It is
# deliberately schematic and does not reproduce object deformation.
var gap_fraction := 1.0

func _draw() -> void:
	var center := size.x * 0.5
	var top := size.y * 0.12
	var bed := size.y * 0.83
	var ram_y := lerpf(bed - size.y * 0.12, top + size.y * 0.14, gap_fraction)
	draw_rect(Rect2(0, 0, size.x, size.y), Color("141e2a"))
	draw_rect(Rect2(center - 180, top, 28, bed - top), Color("526274"))
	draw_rect(Rect2(center + 152, top, 28, bed - top), Color("526274"))
	draw_rect(Rect2(center - 180, top, 360, 28), Color("718294"))
	draw_rect(Rect2(center - 145, bed, 290, 30), Color("718294"))
	draw_rect(Rect2(center - 25, top + 28, 50, maxf(0.0, ram_y - top - 28)), Color("a1b1c0"))
	draw_rect(Rect2(center - 110, ram_y, 220, 25), Color("d1dbe4"))
	draw_rect(Rect2(center - 30, bed - 45, 60, 45), Color("efad61"))
